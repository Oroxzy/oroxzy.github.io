// Chessie: verbindet Brett, Regeln (chess.js) und Stockfish. Der Zustand steht in state; nach jeder Änderung zeichnet
// refresh() alles neu und startet die Suche für die neue Stellung. Antworten zu alten Stellungen werden über
// turnId verworfen.
import { Chess } from '../vendor/chess.js/chess.js';
import { t, tr, isEnglish, initLangSwitch, LANG_STORE } from './lang.js';
import { VOICES } from './voices.js';
import { Engine } from './engine.js';
import { PixelBoard, pixelPiece, pixelSheet } from './board-pixel.js';
import { SNOW, BAYERN, initLooks, keepLook } from './look.js';
import { START_FEN, uciOf, fromUci, replay, encodeGame, decodeGame, readPosition, cleanStart } from './game.js';
import { openingOf, openingAt, openingSaid } from './openings.js';
import { OpeningField, infoOf, mountField } from './opening-field.js';
import { OpeningStage } from './opening-stage.js';
import { PIECE, VALUE, SIDE, LEVELS, GRADES, MEANS, germanSan, findTypedMove, looksLikeMove, asksPromotion, forWhite, forSide, flip, winChance, ratePromotions, queenFirst, promotionReason, scoreText, scoreWords, gradeMove, tellable, explained, overlooked, stopsFor, isNotable, keyMoments, pickMove } from './judge.js';
import { advice, hintPhrases } from './advice.js';
import { explainMove, freeFirst, asRated, stillFalls, varyStarts, explainThreat, explainMistake, mainReason, priceOf, settled, severalGood, namesPiece, moveCost, prizeOf, offerOf, keptGain, unanswered, mateAnswer, threatStays, harmless, nullMoveFen, lineText, extras } from './explain.js';
import { LEADS, TAILS, WHY, CHECK, HOW_IT_MOVES, FRIEND, RETRY, RECALL, recallPhrases, improvedWords, MOMENTS, REFUSE, refuseText, DRAWN, MATING, deedTexts, movePhrase, moveWords, TYPE_HELP, CHOOSE_FIRST, findSaidMove, gradePhrases, promotionPhrase, lookAt, tipPhrase } from './phrases.js';
import { initHeader } from '../shared/header.js';
import { initTheme, initZoom } from '../shared/ui-prefs.js';
import { toast } from '../shared/flash.js';
import { sfx, shot, readySound, moveCues, shotCues, initSound, glowSound, music, readyMusic } from './sound.js';
import { TRACK, dancePlan } from './dance.js';
import { Learn } from './learn.js';
import { LESSONS } from './lessons.js';
import { SAYINGS } from './lesson-rules.js';
import { initVoice, voiceName, voiceId, isOn, speaking, prepare, greet, hush, say, soundAllowed, spoken, recite } from './voice.js';
import { tell, quiet, hurry, again, told, isNew, talkRound, onTalk, onTale, anythingSaid, variety } from './talk.js';
import { isSharp } from './variety.js';
import { whyOver } from './why.js';
import { WhyShow, Marks } from './why-show.js';
import { whyNot, whyIdle, guardOf } from './refuse.js';
import { canMate, drawnBy, mateReason, nearDraw, stuck as aimless, times, towardsMate, winning } from './endgame.js';
import { coachSteps, sameThreat, betterStep, feedbackTexts, luckOf, MUCH } from './coach.js';
import { CoachShow } from './coach-show.js';
import { HoverView, HoverPanel } from './hover-view.js';
import { glow, glowing, onGlow } from './glow.js';
import { KEYS, HINTS, keyRow, initKeys, ownsKeys } from './keys.js';
import { canFull, initFull, initFixed, toggleFull, hintDue } from './fullscreen.js';
import { resultOf, resignResult, eventOf, countGrades, showResult, addAction, setCounts, hideResult, nudgeResult, showEvent, eventPlace, hideEvent, danceRow, setNote, closingNote } from './notice.js';
import { Notebook, themeOf, noteMove, noteSpot, report, closing, fallen, wellKnown, THEMES } from './notebook.js';
import { recall, answer, verdict as judged } from './recall.js';
import { Online, SERVER, newCode, newToken, linkOf, codeIn } from './online.js';
import { CODE, TOKEN } from './room-rules.js';

const $ = (id) => document.getElementById(id);
const STORE = 'chessie-state';
const WELCOME = 'chessie-welcome';   // '1': die Begrüssung ist beantwortet
const THINK_MS = 1500;        // Suche für Rangliste und Pfeile
const THREAT_MS = 350;        // Suche für die Drohung
const GRADE_MS = 500;         // Suche, um beim Spielen einen Zug einzustufen
const MIN_DEPTH = 11;         // weniger tief gerechnet, weil man sofort zog: vor dem Einstufen fertig rechnen (bei Tiefe 8 war das Urteil viermal so oft zu streng)
const PROMOTION_MS = 200;     // Suche je Figur im Umwandlungs-Fenster
const REPLY_DELAY = 450;      // der Computer zieht nicht schneller als das
const RESULT_DELAY = 700;     // so lange bleibt das Schlussbild frei, bevor das Info-Fenster kommt
const POINT_MS = 2500;         // so lange zeigt das Brett bei „Das geht nicht“, woher der König angegriffen ist
const COACH_DELAY = 1100;     // so lange steht der Fehler auf dem Brett (und klingt), bevor die Erklärung beginnt
const HELP_DELAY = 1200;      // so lange muss eine Figur gewählt sein, bis die Stimme erklärt, wie sie zieht
const KNOWS = 3;              // Spielstufe (LEVELS), ab der die Stimme die Regeln nicht mehr erklärt
const LESSON_WAIT = 8000;     // so lange wartet Chessie höchstens mit ihrem Zug, bis eine Regel fertig erklärt ist
const SAFE = 60;              // Gewinnchance (%), ab der man auch nach einem Fehler noch gut steht

const state = {
  mode: 'play', color: 'w', level: 0, help: { play: 'tip', analyse: 'always' }, coach: true, relations: false, count: 3, flipped: false, motion: true,
  // grades: Einstufung je Zugnummer; rival: die Züge, die Chessie selbst gespielt hat (werden nie eingestuft)
  startFen: START_FEN, moves: [], cursor: 0, grades: {}, rival: [],
  mating: '',                // Hilfe beim Mattsetzen: 'asked' schon angeboten, 'on' angenommen
  game: 0,                   // Partie in Chessies Heft (notebook.js), 0: noch keine
};
let chess = new Chess();
let fens = [];                // Stellung vor Zug i (fens[0] = Anfang)
let sans = [];
let turnId = 0;
let tipStage = 0;             // 0 nichts, 1 Figur genannt, 2 Zug gezeigt (der Knopf zieht ihn dann)
let focusRank = 0;            // gewählter Zug in der Rangliste
let hoverRank = null;
let threat = null;
let thinking = false;         // bis das Ergebnis feststeht; so lange zeigt die Seite keine Pfeile, Rangliste und Erklärung
let engineError = '';
let lastMove = null;          // Zug vor der gezeigten Stellung (chess.js, verbose)
let closePromotion = () => {}; // schliesst das offene Umwandlungs-Fenster ohne Wahl
let typedPromotion = false;    // der Zug war getippt: Nach Esc geht es im Eingabefeld weiter
let replaced = null;          // Partie, die ein Link beim Öffnen ersetzt hat
let invited = null;           // Raumcode aus einem Einladungslink (#partie-…)
let fresh = false;            // erster Besuch ohne Link: Begrüssung zeigen
let foreign = false;          // die gespeicherte Partie stammt aus der anderen Sprache: respell()
let respelling = 0;           // läuft es noch, sind die Sätze gemischt (lang „both“): Nach einem Neuladen fängt jede Sprache von vorne an
let badLink = '';             // was zu einem kaputten oder abgebrochenen Link zu sagen ist
const analysis = new Map();   // FEN → Rangliste
let motion = null;            // Bewegung für das nächste Zeichnen: { kind: 'slow' | 'fast', prev: FEN davor, cue(name, info), land(), to: FEN danach, skip() }
let landed = Promise.resolve(); // erfüllt, sobald der letzte Zug ganz zu Ende gelaufen ist (beim Matt: der König liegt)
let echo = 0;                 // Zug, zu dem schon ein Nachklang (Schach, Einstufung, Partieende) gespielt ist
let waiting = null;           // Chessie wartet mit ihrem Zug, bis die Erklärung zum Fehler vorbei ist: () => weiterspielen
let signAsked = -1;           // Zug, dessen Zeichen gerade erklärt wird
let retry = -1;               // Nummer des Zugs, den man gerade nochmals versucht
let previous = null;          // die alte Partie, wenn der zweite Versuch aus dem Rückblick eine neue beginnt
let helped = false;           // stand der beste Zug schon da, als man zog? Dann gibt es kein Lob für ein gutes Auge
let given = false;            // „Diesen Zug spielen“: Chessie hat ihn gewählt, dazu gibt es gar kein Lob
const proposed = new Set();   // Stellung und Zug, die Chessie als besser gezeigt hat: Rechnet sie später tiefer, tadelt sie ihren eigenen Rat nicht
const propose = (uci) => { if (uci) proposed.add(`${chess.fen()} ${uci}`); };
let teaching = -1;            // Abschnitt (talkRound), in dem die Stimme zum eigenen Zug eine Regel erklärt
let helpTimer = 0;            // die Erklärung zur gewählten Figur kommt erst nach HELP_DELAY
let soundAt = 0;              // wann zuletzt ein eigener Klang ausgelöst wurde (der allgemeine Klick schweigt dann)

const engine = new Engine();
const LOADING = t('Chessie lädt noch …');     // langsames Netz: Stockfish ist noch unterwegs

// ---------- Partie gegen ein Gegenüber (online.js, Spielraum in worker/) ----------
const ROOM = 'chessie-online';       // { code, token, color }: die laufende Partie gegen ein Gegenüber
// gezeichnet wird erst, wenn die Seite steht (started): Beim Start verbindet online.open() schon vor dem ersten rebuild()
const online = new Online({ onState: (room) => syncRoom(room), onChange: () => { if (started && !learning()) draw(); } });
let started = false;
let lastRoom = null;                 // vorheriger Stand des Spielraums: Was ist neu?
let joining = false;                 // über einen Einladungslink gekommen: beim ersten Stand die eigene Farbe nennen
const friend = () => state.mode === 'play' && Boolean(online.room);
const together = () => Boolean(online.last?.seated.w && online.last?.seated.b);
const resigned = () => (friend() ? online.last?.resigned || null : null);
// gegen ein Gegenüber zieht man nur am Ende der Partie, mit Verbindung, wenn beide da sind und niemand aufgegeben hat
const waitingOnline = () => friend() && (!atEnd() || !online.ready || !together() || Boolean(resigned()));
// wer gegen wen, für die Texte zum Ergebnis (notice.js, why.js)
const sides = () => ({ mode: state.mode, color: state.color, rival: friend() });
// das Pixel-Brett (das flache „Klassisch“ gibt es seit dem 21.12.2026 nicht mehr)
// beim Lernen antwortet learn.js auf das Brett, sonst die Partie
const learning = () => state.mode === 'learn';
const boardOptions = {
  movesFrom: (square) => (learning() ? learn.movesFrom(square) : movesFrom(square)),
  onMove: (from, to) => (learning() ? learn.onMove(from, to) : tryMove(from, to)),
  onSelect: (square) => { if (learning()) learn.onSelect(square); else { hover.select(); showPieceHelp(square); } },
  // das Schlussfenster steht neben dem Brett: Ein Klick aufs Brett ändert nichts, das Fenster meldet sich nur kurz
  // Vorführung zur Eröffnung: Ein Klick aufs Brett holt die Partie zurück
  onSquare: (square) => (learning() ? learn.onSquare(square) : stage.on ? (stage.end(), true) : !$('noticeResult').hidden ? (nudgeResult($('noticeResult')), true) : whyShow.active ? (whyShow.tap(), true) : coachShow.holds && (coachShow.tap(), true)),
  onMiss: (from, to, dragged) => { if (!learning()) refuse(from, to, dragged); },
  onStuck: (square) => { if (!learning()) stuck(square); },
};
const board = new PixelBoard($('boardPixel'), boardOptions);
const pieceImage = pixelPiece;

const learn = new Learn({ board: () => board, engine, askPromotion, closePromotion: () => closePromotion(), pieceImage, onPlay: () => { state.mode = 'play'; quiet(); refresh(); } });

// Auflösung nach Matt oder Patt: wer dem König welchen Weg versperrt
// Lektion öffnen; mit „Zurück zur Partie“ oder „Spielen“ geht es danach in der Partie weiter
let fromGame = false;
const toLesson = (id) => { pressed('lesson'); jot((game) => game.lessons.push(id)); fromGame = true; learn.lesson = LESSONS.findIndex((one) => one.id === id); learn.step = 0; quiet(); state.mode = 'learn'; refresh(); };
const showing = { back: () => $('typeInput').focus({ preventScroll: true }), pieceImage, lesson: () => (learn.done(LESSONS.findIndex(({ id }) => id === 'werte')) ? null : () => toLesson('werte')), board: () => board, speaking, spoken, voiced: () => isOn() && !$('gameSay').hidden, speak: (texts) => { quiet(); tell(texts, 0.1); } };
const backToEnd = () => { quiet(); const result = endOf(); if (result) showEnd(result); };
const whyShow = new WhyShow({ ...showing, strip: $('why'), onClose: backToEnd });
function showWhy() {
  const why = whyOver(chess, sides());
  if (!why) return;
  hideResult($('noticeResult'));
  board.settle();
  board.stopCelebrating();
  prepare(why.steps.flatMap(({ say }) => say));
  whyShow.start({ ...why, steps: why.steps.map((step) => ({ ...step, text: step.told })) }, chess.turn());
  showBoard();
  showCoach($('why'));
}

// ---------- Fehler erklären, nochmals versuchen, Rückblick (coach.js) ----------
const coachShow = new CoachShow({ ...showing, strip: $('coach'), onStep: () => { verdict.clear(); showCoach(); }, onNudge: chooseFirst });
// Das Brett oder die Eingabe ist gerade nicht dran: sagen, was man tun soll, statt nur zu piepsen
function chooseFirst() {
  sfx('illegal');
  showEvent($('noticeEvent'), { title: t('Chessie wartet'), text: CHOOSE_FIRST }, { place: away(state.cursor ? state.moves[state.cursor - 1].slice(2, 4) : 'e4') });
}
// Nach dem eigenen Fehler zeigt Chessie, was schiefging, und wartet so lange mit ihrem Zug. Das geht auch mit „Hilfen aus“
const coaching = () => state.coach && state.mode === 'play' && !friend() && !engineError;

// ---------- Chessies Heft (notebook.js) ----------
const book = new Notebook();
let playedAt = 0;             // wann der letzte eigene Zug gespielt wurde
let halted = null;            // { game, ply, since }: Die Erklärung zu diesem Zug wartet auf einen Knopf
const device = () => (!matchMedia('(pointer: coarse)').matches ? 'PC' : `${Math.min(innerWidth, innerHeight) < 600 ? 'Handy' : 'Tablet'} ${innerHeight > innerWidth ? 'hoch' : 'quer'}`);
// Nur Partien gegen Chessie kommen ins Heft
function jot(edit) {
  if (state.mode !== 'play' || friend() || quest) return;
  state.game ||= Date.now();
  book.change(state.game, { level: state.level, color: state.color, device: device(), voice: isOn() ? voiceName() : '', help: help(), coach: state.coach }, edit);
}
// „Für Claude kopieren“ (unter den Lektionen) gibt es erst, wenn etwas im Heft steht, und nicht neben der Rückfrage zum Löschen
const drawHeft = () => { $('heftCopy').hidden = !$('resetAsk').hidden || !book.games.length; };
// Womit ging es nach der Erklärung weiter? key wie KEYS in notebook.js
function pressed(key) {
  if (!halted) return;
  const { game: id, ply, since } = halted, voiced = isOn() && !$('gameSay').hidden;
  halted = null;
  if (book.game(id)) book.change(id, {}, ({ slips }) => Object.assign(slips.findLast((slip) => slip.ply === ply) || {}, { key, sec: Math.round((performance.now() - since) / 1000), ...(voiced && { heard: coachShow.heard ? 1 : 0 }) }));
}

// ---------- Die Stelle von letztem Mal (recall.js) ----------
// Vor dem ersten eigenen Zug einer neuen Partie bietet Chessie an einem neuen Tag eine Stelle aus der letzten Partie an. Wer einfach zieht,
// hat abgelehnt. Wer annimmt, sucht den besseren Zug, höchstens zweimal, dann zeigt sie ihn; die neue Partie wartet so lange unberührt
let offer = null;             // was recall() gerade anbietet
let quest = null;             // { ...offer, before (die neue Partie), tries, same (eben derselbe Zug wie damals), done: '' | 'solved' | 'shown', praise }
const offering = () => Boolean(offer) && coaching() && !coachShow.active && !whyShow.active;
const offerSeen = () => offering() && !$('offer').hidden;    // wo sie keinen Platz hat, ist die Frage nicht gestellt und bleibt für ein andermal
function findOffer() {
  offer = null;
  if (quest || !coaching() || state.startFen !== START_FEN || state.moves.some((_, index) => ownMove(index))) return;
  book.load();
  offer = recall(book.games, { now: Date.now(), current: state.game });
}
const noteAnswer = ({ id, spot }, result) => { if (book.game(id)) book.change(id, {}, (game) => answer(game, { fen: spot.fen, now: Date.now(), result })); };
function declineOffer() { noteAnswer(offer, 'no'); offer = null; }
// Am Handy hoch steht das Angebot unter dem Brett (--fit in why.css), und nur so viel davon, wie ganz ins Fenster passt: die ganze Tafel, ohne
// Kopf, ohne den langen Satz oder nur Frage und Knöpfe. Bei gleicher Breite wird es nie grösser: Beim Rollen verschwindet dort die Adressleiste
const OFFER_SIZES = ['full', 'text', 'note', 'small'];
const offerFit = { width: 0, from: 0 };
function drawOffer() {
  const card = $('offer'), layout = document.querySelector('.chess-layout'), root = document.documentElement;
  const show = (size) => { card.hidden = !size; card.dataset.size = size; layout.classList.toggle('is-offer', Boolean(size)); };
  show(offering() ? 'full' : '');
  if (card.hidden || !getComputedStyle(card).getPropertyValue('--fit')) return;
  if (offerFit.width !== root.clientWidth) Object.assign(offerFit, { width: root.clientWidth, from: 0 });
  while (offerFit.from < OFFER_SIZES.length) {
    show(OFFER_SIZES[offerFit.from]);
    if (card.getBoundingClientRect().bottom - root.getBoundingClientRect().top <= innerHeight) return;
    offerFit.from++;
  }
  show('');
}

function startQuest() {
  noteAnswer(offer, 'left');                                                         // lädt man mittendrin neu, ist die Frage vorbei
  quest = { ...offer, before: { ...snapshot(), color: state.color, flipped: state.flipped }, tries: 0, same: false, done: '' };
  offer = null;
  Object.assign(state, { startFen: quest.spot.fen, moves: [], cursor: 0, grades: {}, rival: [], mating: 'asked', color: quest.color, flipped: false });
  previous = tried = null;
  echo = 0;
  landed = Promise.resolve();
  sound('flip');
  quiet();
  hideEvent($('noticeEvent'));
  variety.begin();
  rebuild();
  refresh();
}
// zurück zur neuen Partie, wie sie war; leaveQuest ohne neu zu zeichnen, wenn gleich etwas anderes beginnt
function leaveQuest() {
  if (!quest) return;
  const { before } = quest;
  quest = null;
  board.settle();
  board.stopCelebrating();
  Object.assign(state, before);
  rebuild();
}
function endQuest() { sound('undo'); leaveQuest(); quiet(); refresh(); }

// die Tafel zur Aufgabe, je nachdem, wie weit man ist
function showQuest() {
  const { spot, played, better, tries, same, done } = quest, head = () => RECALL.head, home = { label: t('Zur neuen Partie'), run: endQuest };
  const why = spot.why ? [{ text: spot.why.join(' '), say: spot.why }] : [], move = { better: germanSan(better.san), betterUci: spot.better, betterPhrase: movePhrase(better) };
  if (done === 'shown') { coachShow.begin([betterStep({ ...move, before: spot.fen, why, many: Boolean(spot.many), letters: letters() }, variety)], { head, keep: true, actions: [home] }); return; }
  if (done === 'solved') {
    const uci = state.moves[0], grade = state.grades[0]?.grade, thought = tr`Chessie dachte an ${letters() ? move.better : moveWords(move.betterPhrase)}.`;
    const text = chess.isCheckmate() ? t('Das ist matt.') : uci === spot.better ? why[0]?.text || '' : `${['best', 'good'].includes(grade) ? `${t('Dein Zug ist auch gut.')} ` : ''}${thought}`;
    coachShow.begin([{ title: quest.praise, text, say: [quest.praise, ...(uci === spot.better && !chess.isCheckmate() ? spot.why || [] : [])], fen: chess.fen(), last: [uci.slice(0, 2), uci.slice(2, 4)], arrows: [], move: null }], { head, keep: true, actions: [home] });
    return;
  }
  const leave = { label: t('Zurück zur neuen Partie'), run: endQuest }, solve = { label: t('Besseren Zug zeigen'), run: showSolution }, open = { head, trying: true, keep: true, cancel: endQuest };
  if (state.cursor) { coachShow.begin([{ title: t('Einen Moment …'), text: t('Chessie schaut sich deinen Zug an.'), say: [] }], { ...open, actions: [leave] }); return; }
  const arrows = [{ from: played.from, to: played.to, kind: 'mine' }], [title, text] = tries && !same ? variety.pick(RETRY).split('. ') : [];
  const step = same ? { title: RECALL.same, text: RECALL.ask, say: [RECALL.same, RECALL.ask] } : tries ? { title: `${title}.`, text, say: [`${title}. ${text}`] }
    : { title: RECALL.ask, text: `${RECALL.lead} ${letters() ? germanSan(played.san) : moveWords(movePhrase(played))}. ${RECALL.theme[spot.theme]}`, say: recallPhrases(quest) };
  const hint = () => {
    const from = spot.better.slice(0, 2);
    sound('tip');
    variety.begin();
    const say = [lookAt(from), ...variety.vary([tipPhrase(better.piece)])];
    coachShow.begin([{ ...step, text: say.join(' '), say, arrows }], { ...open, hint: from, actions: [solve, leave] });
    drawArrows();
  };
  coachShow.begin([{ ...step, arrows }], { ...open, actions: [{ label: t('Hinweis'), run: hint }, solve, leave] });
}
function showSolution() { quest.done = 'shown'; noteAnswer(quest, 'shown'); quiet(); variety.begin(); refresh(); }

// Ein Zug in der Aufgabe: Der gemerkte bessere und jedes Matt gelten ohne Rechnen, sonst entscheidet dasselbe Urteil wie in der Partie. Der
// Zug von damals wird nicht nochmals beurteilt, Chessie sagt nur, dass er es war
function chooseQuest(uci) {
  if (quest.done || state.cursor) { coachShow.nudge(); return; }
  quest.same = judged(quest.spot, uci) === 'same';
  if (!quest.same) { play(uci, true); return; }
  board.selected = null;
  sound('undo');
  quiet();
  showQuest();
  draw();
}
async function judgeQuest(current) {
  // schon vorher rechnen, dann kommt das Urteil gleich nach dem Zug
  if (!state.cursor || quest.done) { thinking = false; draw(); if (!quest.done) await analyse(0, GRADE_MS, current); return; }
  let found = ['better', 'mate'].includes(judged(quest.spot, state.moves[0])), known = true;
  if (!found) {
    await gradeLastMove(current);
    if (!current()) return;
    const made = state.grades[0];
    known = Boolean(made);
    found = known && !isNotable(made.grade) && made.loss < quest.spot.loss;
  }
  await Promise.race([landed, pause(2500)]);
  if (!current()) return;
  if (found) {
    thinking = false;
    variety.begin();
    Object.assign(quest, { done: 'solved', praise: variety.pick(improvedWords(state.grades[0]?.grade)) });
    noteAnswer(quest, 'solved');
    afterSound('best', state.cursor, 200);
    showQuest();
    draw();
    return;
  }
  await pause(500);                                                                  // kurz stehen lassen, dann geht der Zug zurück
  if (!current()) return;
  motion?.skip?.();
  const [prev] = fens.slice(1);
  if (known && ++quest.tries > 1) { quest.done = 'shown'; noteAnswer(quest, 'shown'); }
  variety.begin();
  sound('undo');
  echo = 0;
  motion = { kind: 'fast', prev, ...shotCues(prev.split(' ')[1]) };
  Object.assign(state, { moves: [], cursor: 0, grades: {} });
  rebuild();
  refresh();
}

// ---------- Gewonnenes Endspiel (endgame.js) ----------
let asking = false;           // die Rückfrage „Trotzdem ziehen?“ steht da
let asked = '';               // Stellung und Zug, zu denen schon gefragt ist
let shown = '';               // Zug, den die Hilfe beim Mattsetzen gerade zeigt
const words = (text) => { const at = text.indexOf('! ') + 1; return { title: text.slice(0, at), text: text.slice(at + 1) }; };

// Ein selbst gewählter Zug. Verschenkt er eine gewonnene Partie (patt oder zum dritten Mal dieselbe Stellung), fragt die Tafel
// zuerst nach, je Zug einmal. Wer gegen „Geübt“ oder stärker spielt, passt selbst auf
function choose(uci) {
  if (quest) { chooseQuest(uci); return; }
  const key = `${chess.fen()} ${uci}`, fresh = coaching() && state.level < KNOWS && asked !== key && winning(chess.fen(), linesNow()[0]);
  const kind = fresh ? drawnBy(replay(state, state.cursor), uci) : null;
  if (!kind) { if (uci === shown) given = true; play(uci, true); return; }
  const move = new Chess(chess.fen()).move(fromUci(uci));
  asked = key;
  asking = true;
  board.selected = null;
  sound('threat');
  const back = () => { asking = false; coachShow.stop(); quiet(); if (retry === state.cursor) tryAgain(retry); else if (mating()) showMate(); draw(); };
  coachShow.begin([{ ...words(DRAWN[kind]), say: [DRAWN[kind]], arrows: [{ from: move.from, to: move.to, kind: 'threat' }] }], {
    head: () => tr`Dein Zug: ${germanSan(move.san)}`, trying: true, cancel: back, actions: [{ label: t('Anders ziehen'), run: back }, { label: t('Trotzdem ziehen'), run: () => play(uci, true) }],
  });
  draw();
}

// Man ist selbst am Zug (now) oder gleich wieder und könnte einen fast blanken König mattsetzen
const finishing = (now = true) => coaching() && atEnd() && !chess.isGameOver() && now !== computerTurn() && canMate(chess.fen(), state.color);
const mating = (now = true) => state.mating === 'on' && finishing(now);
// Züge bis zum Matt vor jedem eigenen Zug, seit man so mattsetzen könnte
function distances() {
  const own = fens.slice(0, state.cursor).map((fen, index) => index).filter(ownMove), from = own.findLastIndex((index) => !canMate(fens[index], state.color)) + 1;
  return [...own.slice(from).map((index) => state.grades[index]?.away), linesNow()[0]?.mate];
}

// der nächste Zug zum Matt, mit einem Grund; er läuft auf Knopfdruck, oder man zieht ihn selbst
function showMate() {
  const fen = chess.fen(), lines = linesNow(), line = towardsMate(fen, lines);
  if (!line) return false;
  const move = new Chess(fen).move(fromUci(line.pv[0])), at = { from: move.from, to: move.to }, reason = mateReason(fen, line.pv[0]) || explainMove(fen, line, { best: lines[0], last: lastMove })[0];
  // lieber kein Grund als „verbessert deine Stellung“
  const why = reason && reason.text !== WHY.quiet ? reason : { text: TAILS[3], say: [TAILS[3]] };
  helped = true;
  shown = line.pv[0];
  propose(shown);
  variety.begin();
  coachShow.begin([{ title: tr`Nächster Zug: ${letters() ? germanSan(move.san) : moveWords(movePhrase(move))}`, text: why.text, say: [variety.pick(LEADS.best), ...movePhrase(move), ...variety.vary(why.say)], fen, arrows: [{ ...at, kind: 'rank1' }], move: at }], {
    head: () => (line.mate > 0 ? (line.mate > 1 ? tr`Matt in ${line.mate} Zügen` : tr`Matt in ${line.mate} Zug`) : t('Mattsetzen')), trying: true, actions: [{ label: t('Diesen Zug spielen'), run: () => choose(line.pv[0]) }, { label: t('Allein weiterspielen'), run: () => endMating() }],
  });
  drawArrows();
  return true;
}
function endMating() { state.mating = 'asked'; shown = ''; helped = false; save(); coachShow.stop(); quiet(); draw(); }

// Kommt man nicht voran, bietet die Tafel einmal je Partie Hilfe an. „Hilfen: immer“ zeigt den besten Zug ohnehin
function offerMate() {
  if (state.mating || help() === 'always' || !finishing()) return false;
  const near = nearDraw(fens, state.cursor), twice = times(fens, state.cursor) > 1;
  if (!twice && !aimless(distances(), chess.fen(), state.color)) return false;
  const queen = chess.findPiece({ type: 'q', color: state.color }).length > 0, lesson = LESSONS.find(({ id }) => id === (queen ? 'damenmatt' : 'turmmatt'));
  state.mating = 'asked';
  save();
  coachShow.begin([{ title: MATING.offer, text: near ? near.text : t('Das Matt lässt noch auf sich warten.'), say: [...(near?.say || []), MATING.offer] }], {
    head: () => t('Gewonnenes Endspiel'), trying: true, actions: [
      { label: t('Nächsten Zug zeigen'), run: () => { state.mating = 'on'; save(); quiet(); if (!showMate()) endMating(); } },
      { label: tr`Lektion „${lesson.title}“`, run: () => toLesson(lesson.id) },
      { label: t('Nein, danke'), run: endMating }],
  });
  return true;
}
// Hinweis, dass ein Remis näher kommt, solange man klar gewinnt
const remisNear = () => (coaching() && atEnd() && !computerTurn() && !chess.isGameOver() && winning(chess.fen(), linesNow()[0]) ? nearDraw(fens, state.cursor) : null);
// Schach-Buchstaben in den Überschriften erst ab „Mittel“, davor „Springer schlägt h5“
const letters = () => state.level >= 2;
const phraseOf = (index) => movePhrase(new Chess(fens[index]).move(fromUci(state.moves[index])));
const momentOf = (index) => ({ why: [], ...state.grades[index], letters: letters(), uci: state.moves[index], san: sans[index], phrase: phraseOf(index), before: fens[index], after: fens[index + 1], gift: index ? { uci: state.moves[index - 1], san: sans[index - 1], phrase: phraseOf(index - 1) } : null });
const moments = () => keyMoments(state.grades, state.moves.length, ownMove);
const moveNumber = (index) => Number(fens[0].split(' ')[5]) + Math.floor((index + (fens[0].split(' ')[1] === 'b' ? 1 : 0)) / 2);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// zum Zug, der gerade gespielt wurde; das Versprechen ist erfüllt, wenn es weitergeht (bei jeder anderen Wendung, etwa
// zurücknehmen oder neue Partie, beginnt refresh() von vorn, und niemand braucht es mehr)
// again: zurück aus der Lektion, die Erklärung ist schon gehört
let tried = null;             // { index, uci }: der Zug, den man eben nochmals besser machen wollte
let lastTold = null;          // { fen, steps }: die letzte Erklärung zu einem eigenen Zug
function explainLast(current, again = false) {
  const index = state.cursor - 1;
  thinking = false;
  return new Promise((resolve) => {
    waiting = () => { waiting = null; pressed('else'); coachShow.stop(); quiet(); thinking = true; draw(); resolve(); };
    draw();
    landed.then(async () => {
      await pause(COACH_DELAY);
      hurry();                                                                      // „Schach!“ noch ausreden lassen, mehr nicht
      for (let i = 0; i < 60 && speaking() && current(); i++) await pause(80);
      if (!current() || !waiting) return;
      variety.begin();
      hideEvent($('noticeEvent'));                                                   // immer nur ein Gedanke aufs Mal
      // beim dritten Mal zum selben Thema reicht ein Schritt (vor dem Eintragen des Halts gefragt, sonst zählte er sich selbst mit);
      // dazu der Knopf zur Lektion, solange sie nicht gelöst ist. Zurück aus der Lektion steht dieselbe Tafel wieder da
      const same = sameThreat(state.grades, index) || (tried?.index === index && tried.uci === state.moves[index]), slip = book.game(state.game)?.slips.findLast(({ ply }) => ply === index);
      const known = Boolean(slip) && (again ? Boolean(slip.short) : !same && wellKnown(book.game(state.game), slip.theme)), short = known && (['missed', 'free'].includes(slip.theme) ? 'chance' : 'reply'), lesson = short ? LESSONS.findIndex(({ id }) => id === THEMES[slip.theme].lesson) : -1;
      // dort auch mit denselben Worten wie vorher
      const steps = again && lastTold?.fen === fens[index + 1] ? lastTold.steps : coachSteps({ ...momentOf(index), again: same, short }, variety);
      lastTold = { fen: fens[index + 1], steps };
      prepare(steps.flatMap(({ say }) => say));
      if (!again) { halted = { game: state.game, ply: index, since: performance.now() }; jot((game) => { Object.assign(game.slips.findLast(({ ply }) => ply === index) || {}, { halt: 1, ...(short && { short: 1 }) }); noteSpot(game, { ...state.grades[index], ply: index, fen: fens[index], uci: state.moves[index], when: Date.now() }); }); }
      const toIt = lesson >= 0 && !learn.done(lesson) ? [{ label: tr`Lektion „${LESSONS[lesson].title}“`, run: () => toLesson(LESSONS[lesson].id) }] : [];
      // Esc spielt den Zug nicht und öffnet auch keine Lektion: Es entscheidet ein Knopf
      coachShow.begin(steps, { again, also: [betterStep(momentOf(index))].filter(Boolean), head: () => headOf(index), sign: ({ fen }) => (fen === fens[index + 1] ? signOf(index) : null), ...(toIt.length && { cancel: () => coachShow.nudge() }), actions: [{ label: t('Nochmals versuchen'), run: () => { pressed('retry'); tryAgain(index); } }, { label: t('Besseren Zug zeigen'), run: () => { pressed('show'); showBetter(index); } }, { label: t('Weiterspielen'), run: () => { pressed('go'); waiting(); }, firm: true }, ...toIt] });
      drawStatus();
      drawFeedback();
    });
  });
}

// Kopf der Erklärtafel und Schild auf dem Brett: das Urteil über den Zug
const headOf = (index) => { const { grade } = state.grades[index], { label, mark } = GRADES[grade]; return `<span class="grade ${grade}">${mark} ${label}</span> <span class="head-move">${sans[index]}</span>`; };
const signOf = (index) => ({ square: state.moves[index].slice(2, 4), grade: state.grades[index].grade, mark: GRADES[state.grades[index].grade].mark });
// zurück vor den Zug; die Partie bleibt stehen, bis wirklich anders gezogen wird
function tryAgain(index) {
  sound('undo');
  if (state.cursor !== index) goTo(index);
  retry = index;
  tried = { index, uci: state.moves[index], loss: state.grades[index]?.loss ?? 100 };
  variety.begin();
  const words = variety.pick(RETRY), [title, text] = words.split('. '), step = { title, text: letters() ? tr`Findest du etwas Besseres als ${sans[index]}?` : text, say: [words] };
  drawStatus();
  const stay = stayButton(index), show = { label: t('Besseren Zug zeigen'), run: () => showBetter(index) };
  const hint = () => {
    const from = state.grades[index].betterUci.slice(0, 2), { type } = chess.get(from);
    propose(state.grades[index].betterUci);
    sound('tip');
    variety.begin();
    const say = [lookAt(from), ...variety.vary([tipPhrase(type)])];
    coachShow.begin([{ ...step, text: say.join(' '), say }], { head: () => headOf(index), trying: true, keep: true, hint: from, actions: [show, stay] });
    drawArrows();
  };
  coachShow.begin([step], { head: () => headOf(index), trying: true, keep: true, actions: [{ label: t('Hinweis'), run: hint }, show, stay] });
}

// der bessere Zug, vorgemacht in der Stellung davor: Man kann ihn gleich selbst ziehen, mit dem Knopf oder auf dem Brett
function showBetter(index) {
  if (state.cursor !== index) goTo(index);
  retry = index;
  helped = true;
  propose(state.grades[index].betterUci);
  variety.begin();
  const playIt = () => { given = true; echo = 0; play(state.grades[index].betterUci, true); };
  coachShow.begin([betterStep(momentOf(index), variety)], { head: () => headOf(index), trying: true, keep: true, actions: [{ label: t('Diesen Zug spielen'), run: playIt }, stayButton(index)] });
  draw();
}

// doch nicht anders ziehen: zurück ans Ende der Partie; war es der letzte Zug, zieht dann Chessie
const stayButton = (index) => {
  const firm = state.moves.length === index + 1 && !new Chess(fens[index + 1]).isGameOver();
  return { label: firm ? (letters() ? tr`Bei ${sans[index]} bleiben` : t('Bei deinem Zug bleiben')) : t('Zurück zur Partie'), firm, run: () => goTo(state.moves.length) };
};

// Vorführung zu einem oder mehreren eigenen Zügen der Partie, jeweils mit dem besseren Zug
function review(list) {
  if (!list.length) return;
  hideResult($('noticeResult'));
  hideEvent($('noticeEvent'));
  board.settle();
  board.stopCelebrating();
  board.selected = null;
  variety.begin();
  const steps = list.flatMap((index, i) => {
    const moment = momentOf(index), own = coachSteps(moment, variety);
    // zuerst selbst suchen: Die Lösung kommt erst auf Knopfdruck
    if (moment.grade !== 'found' && moment.betterUci) { if (!friend()) own.at(-1).wait = true; own.push({ ...betterStep(moment, variety), solved: true }); }
    if (list.length > 1 || i) Object.assign(own[0], { title: tr`Moment ${i + 1} von ${list.length}, Zug ${moveNumber(index)}`, text: `${own[0].title}. ${own[0].text}` });
    if (!i && list.length > 1) own[0].say = [MOMENTS, ...own[0].say];
    return own.filter(Boolean).map((step) => ({ ...step, index }));
  });
  prepare(steps.slice(0, 4).flatMap(({ say }) => say));
  // gegen ein Gegenüber lässt sich nichts nochmals spielen
  coachShow.begin(steps, { head: ({ index }) => headOf(index), sign: ({ index, fen }) => (fen === fens[index + 1] ? signOf(index) : null), onClose: () => { backToEnd(); draw(); }, actions: ({ index, wait, solved }) => (friend() || state.grades[index].grade === 'found' ? [] : solved ? [{ label: t('Ab hier weiterspielen'), run: () => showBetter(index) }]
    : [{ label: t('Selbst versuchen'), run: () => tryAgain(index) }, ...(wait ? [{ label: t('Besseren Zug zeigen'), run: () => coachShow.next() }] : [])]) });
}

// ---------- Zustand ----------
// gegen ein Gegenüber sind die Hilfen aus, damit es fair bleibt
const help = () => (friend() ? 'off' : state.help[state.mode]);
const atEnd = () => state.cursor === state.moves.length;
// ohne Stockfish ziehst du beide Seiten
// Aus wessen Sicht die Zahlen stehen: in der Partie deine Farbe, in der Analyse die Seite unten auf dem Brett
const viewer = () => (state.mode === 'play' ? state.color : state.flipped ? 'b' : 'w');
const opponentNamed = () => (state.mode === 'play' && !engineError ? state.color : undefined);
// der Gegner ist am Zug: Stockfish oder ein Gegenüber (das braucht Stockfish nicht)
const computerTurn = () => state.mode === 'play' && (friend() || !engineError) && chess.turn() !== state.color && !chess.isGameOver() && !resigned();
const reviewing = () => computerTurn() && !atEnd();            // Rückblick auf eine Stellung, in der Stockfish am Zug war
const linesNow = () => analysis.get(chess.fen()) || [];
const depthOf = (lines) => (lines?.length ? lines[0].depth : 0);
const threatShown = () => Boolean(threat) && !thinking && (help() === 'always' || (help() === 'tip' && tipStage >= 1));
// zweiter Versuch, die Lösung steht noch nicht da: Auch „Hilfen: immer“ verrät sie dann nicht
const puzzling = () => retry >= 0 && retry === state.cursor && !helped;
const revealed = () => (help() === 'always' && !puzzling()) || (help() === 'tip' && tipStage >= 2);

const LANG = isEnglish() ? 'en' : 'de';
function save() {
  // mitten in der Aufgabe bleibt die neue Partie gespeichert
  try { localStorage.setItem(STORE, JSON.stringify({ ...state, ...quest?.before, lang: respelling ? 'both' : LANG })); } catch { /* ohne Speicher geht es auch */ }
}

function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* kaputt: neu anfangen */ }
  if (saved && typeof saved === 'object') {
    if (['learn', 'analyse'].includes(saved.mode)) state.mode = saved.mode;
    if (saved.color === 'b') state.color = 'b';
    if (LEVELS[saved.level]) state.level = saved.level;
    if (saved.coach === false) state.coach = false;
    if (saved.relations === true) state.relations = true;
    for (const mode of ['play', 'analyse']) if (['tip', 'always', 'off'].includes(saved.help?.[mode])) state.help[mode] = saved.help[mode];
    if ([1, 3, 5].includes(saved.count)) state.count = saved.count;
    state.flipped = Boolean(saved.flipped);
    if (saved.motion === false) state.motion = false;
    if (['asked', 'on'].includes(saved.mating)) state.mating = saved.mating;
    try {
      saved.startFen = cleanStart(saved.startFen);
      replay(saved);
      // Zeiger und Einstufungen nur, wenn sie passen: ein kaputter Zeiger oder eine unbekannte Einstufung legte sonst
      // die ganze Seite lahm (fromUci, drawFeedback)
      const cursor = Number.isInteger(saved.cursor) ? Math.max(0, Math.min(saved.cursor, saved.moves.length)) : saved.moves.length;
      // schlechte Züge aus der Zeit vor den neuen Stufen (23.12.2026) ebenso: Ihnen fehlt, was die Erklärung braucht
      const grades = Object.fromEntries(Object.entries(saved.grades || {}).filter(([, grade]) => GRADES[grade?.grade] && (['best', 'good'].includes(grade.grade) || typeof grade.betterUci === 'string')));
      const rival = Array.isArray(saved.rival) ? saved.rival.filter((index) => Number.isInteger(index) && index >= 0 && index < saved.moves.length) : [];
      Object.assign(state, { startFen: saved.startFen, moves: saved.moves, cursor, grades, rival, game: Number(saved.game) || 0 });
      foreign = (saved.lang || 'de') !== LANG;
    } catch { /* ungültige Partie: Grundstellung */ }
  }
  if (!saved) state.mode = 'learn';                        // erster Besuch: mit den Lektionen anfangen
  // #lernen öffnet die Lektionen, #lernen-3 die dritte
  const lesson = /^#lernen(?:-(\d+))?$/.exec(location.hash);
  if (lesson) {
    state.mode = 'learn';
    if (lesson[1] && LESSONS[lesson[1] - 1]) { learn.lesson = lesson[1] - 1; learn.step = 0; }
    history.replaceState(null, '', location.pathname + location.search);
  }
  // Einladung zu einer Partie gegen ein Gegenüber: nach setUp() beitreten (joinRoom)
  invited = codeIn(location.hash);
  if (invited) history.replaceState(null, '', location.pathname + location.search);
  const linked = decodeGame(location.hash.slice(1));
  if (linked) {
    replaced = snapshot();
    const { startFen, moves, cut } = linked;
    Object.assign(state, { startFen, moves, cursor: moves.length, grades: {}, rival: [], game: 0, mode: 'analyse' });
    if (cut) badLink = t('Der Link war nicht vollständig. Geladen ist die Partie bis zum letzten ganzen Zug.');
    history.replaceState(null, '', location.pathname + location.search);
  } else if (/^#(z=|fen=|partie-)/.test(location.hash)) {
    badLink = t('Dieser Link ist unvollständig oder kaputt. Lass ihn dir nochmals schicken.');
    history.replaceState(null, '', location.pathname + location.search);
  }
  // erster Besuch, nicht über einen geteilten Link; auch noch nach einem Neuladen, solange nichts gespielt ist (welcome()
  // fragt nur, wer noch nie geantwortet hat). Nach einem kaputten Link erst beim nächsten Mal, sonst verdeckt sie den Hinweis
  fresh = (!saved || (saved.mode === 'learn' && !saved.moves?.length)) && !lesson && !invited && !linked && !badLink;
}

const snapshot = () => ({ mode: state.mode, startFen: state.startFen, moves: [...state.moves], cursor: state.cursor, grades: { ...state.grades }, rival: [...state.rival], mating: state.mating, game: state.game });

// ---------- Tasten (keys.js) ----------
const buttonsIn = (selector) => [...document.querySelectorAll(selector)].filter((button) => button.getClientRects().length);
const pressKey = (button) => { if (!button) return false; if (!button.disabled) button.click(); return true; };
// Knöpfe der Kopfzeile stehen in schmalen Fenstern im Menü und wirken auch dann; in einer Lektion gibt es manche nicht
const pressAnywhere = (id) => !(learning() && $(id).closest('.only-game')) && !$(id).closest('[hidden]') && pressKey($(id));
// der goldene Knopf, den die Leertaste drückt
const mainButton = () => buttonsIn(!$('noticeResult').hidden ? '#noticeResult .notice-buttons .primary' : coachShow.active ? '#coach .coach-actions .primary' : 'button.primary')[0];
// die Knöpfe für 1, 2, 3. Im Schlussfenster zuerst die Knöpfe unten, damit die 1 immer der goldene ist, danach der im Feld aus dem Heft
const pickButtons = () => (!$('promotion').hidden ? buttonsIn('#promotion .choice button')
  : !$('noticeResult').hidden ? [...buttonsIn('#noticeResult .notice-buttons button'), ...buttonsIn('#noticeResult .notice-note button')]
  : coachShow.active ? buttonsIn('#coach .coach-actions button')
  : offering() ? buttonsIn('#offer button')
  : learning() ? (buttonsIn('#lessonChoices button').length ? buttonsIn('#lessonChoices button') : buttonsIn('#lessonTip, #lessonAgain')) : []);
// Welche Taste drückt diesen Knopf gerade? Steht klein am Knopf, solange die Maus darauf zeigt (chessie.css [data-key]); '' = keine
function keyHint(button) {
  if (button.id === 'newButton' && friend()) return '';
  const fixed = HINTS[button.id] || { '-1': '←', 1: '→', 0: 'Esc' }[button.dataset.why] || (button.id === 'lessonBack' && '←') || (button.matches('.notice-close, .keys-close') && 'Esc');
  if (fixed) return fixed;
  if (whyShow.active && !coachShow.active && $('noticeResult').hidden) return '';
  if (button === mainButton()) return t('Leertaste');
  const index = pickButtons().indexOf(button);
  return index >= 0 && index < 9 ? String(index + 1) : '';
}
const NEW_AGAIN = 4000;         // ms: so lange gilt das zweite N
let newAsked = -NEW_AGAIN;
const keyDeeds = {
  main() {
    if (whyShow.active && !coachShow.active && $('noticeResult').hidden) { whyShow.next(); return true; }
    return pressKey(mainButton());
  },
  pick: (index) => pressKey(pickButtons()[index]),
  // ein Zug beginnt: ins Eingabefeld, das Zeichen kommt von selbst hinterher
  type() {
    if (!$('noticeResult').hidden) { nudgeResult($('noticeResult')); return true; }
    if (waiting && coachShow.active) { coachShow.nudge(); return true; }
    const input = $('typeInput');
    if (document.activeElement !== input && input.getClientRects().length) { input.select(); input.focus({ preventScroll: true }); }
    return false;
  },
  say: () => pressAnywhere(learning() ? 'lessonSay' : 'gameSay'),
  sound: () => pressAnywhere('soundButton'),
  flip: () => pressAnywhere('flipButton'),
  // der Haken „Angriff und Deckung zeigen“; wo es ihn nicht gibt (Lektion, Gegenüber), tut die Taste nichts
  relations() {
    if (!$('relationsToggle').getClientRects().length) return;
    setRelations(!state.relations);
    toast(state.relations ? t('Angriff und Deckung: an. Fahr mit der Maus auf eine Figur.') : t('Angriff und Deckung: aus.'));
  },
  // gegen ein Gegenüber wäre die Partie weg: dort nur mit dem Knopf. Mitten in der Partie zweimal N: Wer „Nf3“ tippt, meint den Springer
  new() {
    if (friend()) { toast(t('Gegen ein Gegenüber geht das nur mit dem Knopf „Neu“.')); return; }
    if (!learning() && state.moves.length && !endOf() && performance.now() - newAsked > NEW_AGAIN) { newAsked = performance.now(); toast(t('Neue Partie? Dann drück nochmals N.'), { duration: NEW_AGAIN }); return; }
    newAsked = -NEW_AGAIN;
    pressAnywhere('newButton');
  },
  dance: () => pressAnywhere('danceButton'),
  full: () => toggleFull(document),
  help: () => $('keys').showModal(),
};

// ab der gezeigten Stellung geht die Partie anders weiter: Was danach kam, fällt weg
function cutHere() {
  state.moves.length = state.cursor;
  for (const key of Object.keys(state.grades)) if (Number(key) >= state.cursor) delete state.grades[key];
  state.rival = state.rival.filter((index) => index < state.cursor);
}

// Die Partie wurde ersetzt: Die alte lässt sich eine Weile zurückholen
const bringBack = (before) => { Object.assign(state, before); previous = null; quiet(); hideEvent($('noticeEvent')); rebuild(); if (foreign && before === replaced) respell(); refresh(); };
function offerBack(text, before) {
  if (!before.moves.length) return;
  toast(text, { duration: 8000, action: { label: t('Zurückholen'), run: () => bringBack(before) } });
}

function rebuild() {
  const game = new Chess(state.startFen);
  fens = [game.fen()];
  sans = [];
  for (const uci of state.moves) { sans.push(germanSan(game.move(fromUci(uci)).san)); fens.push(game.fen()); }
  chess = replay(state, state.cursor);
  lastMove = chess.history({ verbose: true }).at(-1) || null;
}

// ---------- Klang ----------
// Klang zu einer Bedienung; der allgemeine Klick für „übrige Knöpfe“ (setUp) bleibt dann still
function sound(name) { soundAt = performance.now(); sfx(name); }
// Eine Partie beginnt: Trommelwirbel. Im bayrischen Aussehen schiessen stattdessen alle Bauern, die danach auf dem Brett
// stehen, einmal in die Luft; niemand muss darauf warten. Nicht in den Lektionen und nicht unter einer Erklärung
function fanfare() {
  if (!BAYERN) { sound('newgame'); return; }
  readySound();
  soundAt = performance.now();
  const still = () => !learning() && !coachShow.active && !whyShow.active;
  setTimeout(() => { if (still()) board.salute(shot, still); }, 0);          // erst wenn die neue Stellung dasteht
}

// höchstens ein Nachklang je Zug: Schach oder Partieende kurz nach dem Aufsetzen, sonst die Einstufung
function afterSound(name, ply, delay = 0) {
  if (echo === ply) return;
  echo = ply;
  setTimeout(() => sfx(name), delay);
}

// Nachklang, wenn die Figur aufgesetzt hat; die Klänge des Zugs selbst macht moveCues. game: Stellung nach dem Zug
function afterLanding(game, byPlayer, ply) {
  if (game.isCheckmate()) afterSound(state.mode === 'play' && !byPlayer ? 'lose' : 'win', ply, 380);
  else if (game.isGameOver()) afterSound('draw', ply, 380);
  else if (game.inCheck()) afterSound('check', ply, 300);
}

// ---------- Stimme ----------
// Was die Stimme sagt, steht als Bausteine in phrases.js; sie spricht nur aus, was auch auf dem Bildschirm steht
function threatPhrases() {
  return threatShown() ? [variety.pick(LEADS.threat), ...threat.phrase, ...variety.vary(threat.say)] : [];
}

// Zug der Rangliste mit Gründen. asked: danach gefragt (Tipp, Klick), dann ausführlich; after: es ging schon etwas voraus;
// warned: Die Drohung ist schon gesagt, „Darum …“ schliesst daran an; brief: nur den Zug, der Grund steht in der Tafel (ein
// zwingender Grund, etwa ein Damengewinn, gehört trotzdem dazu)
function movePhrases(rank, { asked = true, after = false, warned = told(LEADS.threat), brief = false } = {}) {
  const lines = linesNow();
  if (!lines[rank] || chess.isGameOver()) return [];
  return advice({ fen: chess.fen(), lines, rank, last: lastMove, threat, warned, asked, after, brief, side: state.mode === 'analyse' ? chess.turn() : '' }, variety);
}

let bestTold = -1;            // Abschnitt (talkRound), in dem der beste Zug schon genannt wurde
let advised = '';             // zuletzt von selbst genannter bester Zug
let advisedAt = '';           // und die Stellung dazu
function bestIsTold() { bestTold = talkRound(); variety.turn++; propose(linesNow()[0]?.pv[0]); }
function tellBest(pause) {
  variety.begin();
  const texts = movePhrases(0);
  if (!texts.length) return;                                // noch nicht gerechnet: advise() holt es nach
  tell(texts, pause);
  bestIsTold();
}

// abwechselnd zwei Fassungen, aber je Stellung immer dieselbe: So steht da, was die Stimme sagt
function tipPhrases() {
  const [line] = linesNow(), from = line?.pv[0].slice(0, 2);
  return from ? hintPhrases(from, chess.get(from).type, line, state.cursor >> 1) : [];
}

let opened = null;            // { round, text }: Name einer neuen Eröffnung, der noch auf die Warnung wartet

// ---------- Info-Feld zur Eröffnung (opening-field.js) ----------
// Der Knopf zeigt die Eröffnung der gezeigten Stellung, in „Spielen“ und „Analyse“. Erzählt wird nur auf Klick; quiet() und jede
// Ansage, die zählt, beenden die Erzählung (talk.js onTale)
let safeStore = null;
try { safeStore = localStorage; } catch { /* ohne Speicher: Jede Eröffnung leuchtet nach dem Neuladen wieder */ }
// Solange die Vorführung läuft, wartet ein neuer Zug (motion); danach zeichnet draw() ihn wie sonst. Hält dann schon die Erklärtafel
// das Brett, läuft er nicht mehr; was auf sein Aufsetzen wartet (landed), geht trotzdem weiter. Steht das Schlussfenster noch
// aus (endDue: die Figuren jubeln), erzählt nur die Stimme
const stage = new OpeningStage({ board: () => board, voice: () => Math.max(0, VOICES.findIndex(({ id }) => id === voiceId())), sign: $('stageSign'), free: () => !coachShow.active && !whyShow.active && !dancing && endDue !== state.moves.join() && ($('noticeResult').hidden || $('noticeResult').classList.contains('beside')), onBegin: () => { unpoint(); verdict.clear(); hideEvent($('noticeEvent')); }, onEnd: () => queueMicrotask(() => {
  if (stage.on) return;
  if (motion?.skip && (coachShow.holds || coachShow.rolling)) { motion.skip(); landed.then(() => hideEvent($('noticeEvent'))); }
  draw();
}) });
const field = new OpeningField({ stage, voiced: () => isOn() && !$('gameSay').hidden, who: voiceName, said: openingSaid, speak: recite, ready: prepare, hush, store: safeStore, onChange: () => shine() });
const fieldSeat = mountField(field, { board: () => board.svg });
onTale({ busy: () => field.telling && field.aloud, stop: () => field.stop() });
// ---------- Angriff und Deckung zeigen (hover-view.js) ----------
// Haken neben „Fehler erklären“, Taste I: beim Spielen und in der Analyse, nicht gegen ein Gegenüber (dort sind die Hilfen aus). „Hilfen aus“
// ändert daran nichts: Der Haken gilt für sich. Solange etwas anderes das Brett braucht (free), zeigt sich nichts
const relating = () => state.relations && !learning() && !friend();
let hoverLive = false;        // eine Figur wird gerade auf dem Brett gezeigt: Pfeile und Urteilszeichen weichen so lange
let hoverSpot = '';           // Stellung, Seite unten und Partie, für die HoverView zuletzt von vorn begann
const hover = new HoverView({
  board: () => board, chess: () => chess,
  // wie die Erklärungen sprechen: beim Spielen deine Farbe; wo du beide Seiten ziehst (Analyse, ohne Stockfish), wer am Zug ist
  you: () => (state.mode === 'play' && !engineError ? state.color : chess.turn()),
  free: () => !stage.on && !whyShow.active && !coachShow.active && !coachShow.holds && !coachShow.rolling && $('noticeResult').hidden && $('promotion').hidden
    && !dancing && !board.party && !board.rave && !document.querySelector('dialog[open]'),
  onChange: (shown, live) => { hoverPanel.render(shown); if (live !== hoverLive) { hoverLive = live; drawExplain(); drawArrows(); drawVerdict(); } },
});
const hoverPanel = new HoverPanel($('explainCard'), $('relations'), { body: $('explain'), frame: document.querySelector('.board-wrap'), view: hover });
function setRelations(on) { state.relations = on; save(); draw(); }
// neue Stellung, gedrehtes Brett, andere Partie: von vorn; sonst nur nachsehen, ob inzwischen eine Sperre gilt
function drawHover() {
  const spot = [chess.fen(), board.flipped, state.mode, state.game].join();
  if (spot !== hoverSpot) { hoverSpot = spot; hover.reset(); } else hover.update();
}

function drawOpening() {
  const found = learning() ? null : openingAt(fens, state.cursor);
  field.update(found && infoOf(found.name), found?.ply, state.cursor);
}
// Der Knopf steht zuoberst bei dem, was gerade hilft; solange das Schlussfenster dort steht, darunter (Schäfermatt, Narrenmatt).
// Unter einer Erklärung ist das Feld zu
function seatOpening() {
  const { slot } = fieldSeat, end = !$('noticeResult').hidden && $('noticeResult').classList.contains('beside');
  const home = document.querySelector(end ? '.explain-slot' : '.side-now');
  if (coachShow.active || whyShow.active || slot.parentNode !== home) field.close();
  if (end && home.lastElementChild !== slot) home.append(slot);
  if (!end && home.firstElementChild !== slot) home.prepend(slot);
}

// Sobald Rangliste und Drohung stehen: von selbst nur, was „Hilfen: immer“ oder der Tipp-Knopf schon zeigt
function advise() {
  if (help() === 'always' && puzzling()) return;
  variety.begin();
  // geht es nur um einen Bauern, steht die Drohung bei „Hilfen: immer“ bloss da; sonst redet sie zu fast jedem Zug
  const warning = told(LEADS.threat) || (threat?.small && help() === 'always') ? [] : threatPhrases();
  const name = opened?.round === talkRound() && !warning.length ? [opened.text].flat() : [];
  opened = null;
  const near = remisNear()?.say || [];
  // die Erzählung zur Eröffnung läuft: Nur eine Warnung geht vor, Name und bester Zug bleiben weg
  if (field.telling && !warning.length && !near.length) return;
  let best = [];
  const line = linesNow()[0];
  if (line && revealed() && bestTold !== talkRound() && !chess.isGameOver()) {
    // derselbe ruhige Zug wie beim letzten Mal: nicht noch einmal, Pfeil und Liste zeigen ihn weiter
    // (auch kein Matt, wenn man nach dem Schluss der Partie zur selben Stellung zurückkommt)
    const same = line.pv[0] === advised, here = chess.fen();
    if (!same || (here !== advisedAt && (threat?.mate || isSharp(explainMove(here, line, { last: lastMove }))))) best = movePhrases(0, { asked: false, after: warning.length + name.length > 0 || anythingSaid(), ...(warning.length && { warned: true, brief: true }) });
    advised = line.pv[0];
    advisedAt = here;
    if (best.length) bestIsTold(); else bestTold = talkRound();
  }
  tell([...name, ...near, ...warning, ...best], 0.5);
}

// den eigenen Zug kommentieren; beim Blättern in der Analyse nur die schlechten. Gelobt wird höchstens jeder dritte Zug,
// ein ausgenutzter Fehler des Gegners und ein geglückter zweiter Versuch jedes Mal
const PRAISE_LATE = 2;        // Sekunden
let praised = -9;
function comment(byPlayer) {
  const index = state.cursor - 1, grade = state.grades[index], improved = byPlayer && retriedWell(index);
  if (!grade || given || !ownMove(index) || (help() === 'off' && !coaching()) || chess.isGameOver()) return;
  const always = help() === 'always';                         // dann hat sie den besten Zug schon vorher genannt: kein Lob
  if (!byPlayer && (state.mode !== 'analyse' || !isNotable(grade.grade))) return;
  // sind nur die Erklärungen an, bleibt es bei allem anderen still: auch bei einem Fehler, für den Chessie nicht anhält
  if (help() === 'off' && isNotable(grade.grade)) return;
  // wer gleich matt ist oder verloren hat, will kein Lob hören
  const rival = analysis.get(chess.fen())?.[0];
  if (!improved && grade.grade === 'best' && rival && winChance(rival) > 95) return;
  if (!improved && grade.grade === 'best' && (always || help() === 'off' || Math.abs(index - praised) < 6)) return;
  if (['best', 'found'].includes(grade.grade)) praised = index;
  // in der Analyse kommt die beste Antwort gleich danach als bester Zug der anderen Seite
  const reason = always && state.mode === 'analyse' ? null : grade.reason || grade.price;
  const round = talkRound();
  // nach dem Aufsetzen und dem Klang der Einstufung
  landed.then(() => {
    variety.begin();
    const why = grade.grade === 'missed' ? variety.vary(grade.why.slice(0, 1).flatMap(({ say }) => say)) : [];
    // ein Lob, das erst nach Chessies Antwort käme, bleibt weg; erklärt die Stimme gerade eine Regel, wartet Chessie auch darauf
    tell(improved ? variety.pick(improvedWords(grade.grade)) : gradePhrases({ grade: grade.grade, mate: grade.mate, free: grade.piece || (grade.free && !grade.fades), gifted: grade.gifted, better: grade.betterPhrase, reason: reason && { ...reason, say: variety.vary(reason.say || []) }, why }, variety.pick), byPlayer ? 0.75 : 0.2, round, (improved || !isNotable(grade.grade)) && teaching !== round ? PRAISE_LATE : Infinity);
  });
}
// der zweite Versuch ist geglückt: kein Fehler mehr, und wirklich besser als der erste
const retriedWell = (index) => retry === index && Boolean(state.grades[index]) && !isNotable(state.grades[index].grade) && !(tried?.index === index && state.grades[index].loss > tried.loss);

// ---------- Züge ----------
// Ziele einer Figur; own = jetzt spielbar. Für Figuren der anderen Seite: wohin sie ziehen könnten.
// rank = Platz unter den besten Zügen, wenn deren Pfeile gerade zu sehen wären (1 = bester); sonst fehlt er
function movesFrom(square) {
  const piece = chess.get(square);
  if (!piece || chess.isGameOver()) return [];
  let moves, own = false;
  if (piece.color === chess.turn()) {
    moves = chess.moves({ square, verbose: true });
    own = !computerTurn() && !waitingOnline();
  } else {
    const fen = nullMoveFen(chess.fen());
    if (!fen) return [];
    moves = new Chess(fen).moves({ square, verbose: true });
  }
  const best = new Map();
  if (own && revealed() && !thinking) linesNow().slice(0, state.count).forEach((line, rank) => {
    const move = fromUci(line.pv[0]);
    if (move.from === square && !best.has(move.to)) best.set(move.to, rank + 1);
  });
  const seen = new Set();
  return moves.filter((m) => !seen.has(m.to) && seen.add(m.to)).map((m) => ({ to: m.to, capture: Boolean(m.captured), own, rank: best.get(m.to) }));
}

async function tryMove(from, to) {
  if (computerTurn()) return;
  if (waitingOnline()) { sfx('illegal'); toast(onlineRefusal()); return; }
  const options = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!options.length) return;
  let move = options[0];
  if (options.length > 1) {
    let id = turnId;
    // bei Gleichstand dieselbe Figur wie in der Rangliste, sonst die Dame
    const prefer = linesNow().map((line) => line.pv[0]).find((uci) => options.some((m) => uciOf(m) === uci))?.[4];
    // Hilfe immer: gleich zeigen, was jede Figur bringt; auf Knopfdruck: mit „Tipp“; aus: nichts.
    // Die Prüfung braucht Stockfish für sich: Die neue turnId beendet die laufende Analyse der Stellung
    const rate = help() === 'off' ? null : async () => {
      id = ++turnId;
      const rated = await promotionHelp(options, prefer);
      if (rated && id === turnId) { quiet(); tell(promotionPhrase(rated.best)); }
      return rated;
    };
    const choice = await askPromotion(chess.turn(), { rate, now: revealed() });
    if (id !== turnId) return;
    // ohne Wahl beginnt die Analyse neu
    if (!choice) { const stage = tipStage; refresh(); tipStage = stage; draw(); return; }
    move = options.find((m) => m.promotion === choice);
  }
  choose(uciOf(move));
}

// Wie gut ist jede Umwandlung? Stockfish prüft die vier Stellungen nach dem Zug kurz. null, wenn es nicht geht.
// Ergebnis wie ratePromotions, dazu reason: warum diese Figur (promotionReason)
const KNIGHT_JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
async function promotionHelp(options, prefer) {
  const scores = {};
  try {
    for (const move of options) {
      const after = new Chess(move.after), type = move.promotion;
      if (after.isCheckmate()) { scores[type] = { mate: 1 }; continue; }
      if (after.isGameOver()) { scores[type] = { cp: 0, stalemate: after.isStalemate() }; continue; }
      const { lines, aborted } = await engine.search({ fen: move.after, movetime: PROMOTION_MS });
      if (aborted || !lines.length) return null;
      const score = flip(lines[0]);
      // Stockfish zählt ab dem Gegenzug; mitgezählt wird die Umwandlung selbst, so heisst mate 1 nur „sofort matt“
      if (score.mate > 0) score.mate += 1;
      score.check = after.isCheck();
      // ein neuer Springer: welche gegnerischen Figuren greift er an (für die Gabel)
      if (type === 'n') score.forks = KNIGHT_JUMPS.map(([f, r]) => String.fromCharCode(move.to.charCodeAt(0) + f) + (Number(move.to[1]) + r))
        .map((square) => ({ square, piece: /^[a-h][1-8]$/.test(square) ? after.get(square) : null }))
        .filter(({ piece }) => piece && piece.color !== move.color && piece.type !== 'p' && piece.type !== 'k')
        .map(({ square, piece }) => ({ square, type: piece.type })).sort((a, b) => VALUE[b.type] - VALUE[a.type]);
      const answer = lines[0].pv[0] && after.move(fromUci(lines[0].pv[0]));
      if (answer) Object.assign(score, { reply: germanSan(answer.san), taken: answer.to === move.to });
      scores[type] = score;
    }
  } catch { return null; }
  const rated = ratePromotions(scores, prefer);
  return { ...rated, reason: promotionReason(rated.best, scores) };
}

// Fenster mit den vier Figuren; gibt die gewählte zurück oder null (Escape, Klick daneben).
// rate(): liefert { best, words } für die Hinweise; now: gleich zeigen, sonst erst auf „Tipp“
function askPromotion(color, { rate = null, now = false } = {}) {
  const box = $('promotion');
  closePromotion();
  hideEvent($('noticeEvent'));                              // „Der Gegner hat umgewandelt“ stünde sonst über der eigenen Wahl
  return new Promise((resolve) => {
    let open = true;
    closePromotion = () => done(null);
    typedPromotion = document.activeElement === $('typeInput');
    const done = (value) => { open = false; closePromotion = () => {}; box.hidden = true; box.replaceChildren(); box.onclick = box.onkeydown = box.onpointerdown = null; resolve(value); };
    const words = {}, head = document.createElement('p');
    head.className = 'head';
    head.textContent = t('Was soll dein Bauer werden?');
    box.append(head);
    for (const type of ['q', 'r', 'b', 'n']) {
      const choice = document.createElement('div');
      choice.className = 'choice';
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', PIECE[type].name);
      button.innerHTML = `<img src="${pieceImage(color, type)}" alt="">`;
      button.onclick = (event) => { event.stopPropagation(); done(type); };
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = PIECE[type].name;
      words[type] = document.createElement('span');
      words[type].className = 'word';
      choice.append(button, name, words[type]);
      box.append(choice);
    }
    const foot = document.createElement('div');
    foot.className = 'foot';
    box.append(foot);
    const show = async () => {
      foot.textContent = t('Chessie prüft die vier Figuren …');
      const rated = await rate();
      if (!open) return;
      foot.textContent = rated ? rated.reason || '' : t('Im Moment geht das nicht.');
      for (const [type, word] of Object.entries(rated?.words || {})) {
        words[type].textContent = word;
        words[type].parentElement.classList.toggle('best', type === rated.best);
        words[type].parentElement.firstChild.setAttribute('aria-label', `${PIECE[type].name}: ${word}`);
      }
    };
    if (rate && now) show();
    else if (rate) {
      const tip = document.createElement('button');
      tip.type = 'button';
      tip.textContent = t('Tipp');
      tip.onclick = (event) => { event.stopPropagation(); sound('tip'); show(); };
      foot.append(tip);
    }
    // „daneben“ zählt nur, wenn der Finger auch im Fenster aufgesetzt hat: Am Handy geht der Klick des Antippens, das das
    // Fenster geöffnet hat, sonst ans Fenster und schlösse es gleich wieder
    let inside = false;
    box.onpointerdown = () => { inside = true; };
    box.onclick = () => { if (inside) done(null); };
    box.onkeydown = (event) => {
      if (event.key !== 'Tab') return;
      const all = [...box.querySelectorAll('button')], next = all.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1);
      all.at(next % all.length).focus();
      event.preventDefault();
    };
    box.hidden = false;
    box.querySelector('button').focus();
    // Geht das Fenster beim Drücken der Maus auf, holt sich danach die Seite den Fokus; Esc und Pfeiltasten brauchen ihn hier
    requestAnimationFrame(() => { if (open && !box.contains(document.activeElement)) box.querySelector('button').focus(); });
  });
}

function play(uci, byPlayer) {
  clearTimeout(helpTimer);
  if (byPlayer) quiet(); else hurry(0.8);
  if (byPlayer && offerSeen()) declineOffer();
  // gegen ein Gegenüber: der Spielraum prüft den Zug und schickt ihn weiter (lehnt er ab, kommt der alte Stand zurück)
  if (byPlayer && friend()) online.move(uci, state.cursor);
  if (byPlayer) playedAt = performance.now();
  if (byPlayer) helped = helped || revealed();
  // zweiter Versuch mitten in einer Partie, die schon weiter war: Sie lässt sich zurückholen
  const whole = byPlayer && retry === state.cursor && state.moves.length > state.cursor + 1 ? { ...snapshot(), cursor: state.moves.length } : null;
  previous = whole;
  if (!atEnd()) cutHere();
  if (!byPlayer && !friend()) state.rival.push(state.cursor);
  const prev = chess.fen();
  state.moves.push(uci);
  state.cursor++;
  rebuild();
  if (chess.isGameOver()) endDue = state.moves.join();
  // der Zug läuft sichtbar übers Brett: der des Computers gemächlich, der eigene flott; Klang beim Aufsetzen
  const move = new Chess(prev).move(fromUci(uci)), game = chess, ply = state.cursor;
  let done;
  motion?.skip?.();
  landed = new Promise((resolve) => { done = resolve; });
  const cue = moveCues(move, () => afterLanding(game, byPlayer, ply));
  motion = { kind: byPlayer ? 'fast' : 'slow', prev, cue, land: () => { cue('land'); done(); }, to: chess.fen(), skip: done };
  refresh(byPlayer);
  announce(move, game, ply);
  if (whole && !game.isGameOver()) offerBack(t('Es geht ab hier weiter.'), whole);      // sonst steht der Knopf im Schlussfenster
}

// Name der Eröffnung, die genau mit dem Zug zur Stellung ply neu erreicht ist (sonst null): wird einmal angesagt
function newOpening(ply) {
  const now = openingOf(fens, ply), before = ply > 1 ? openingOf(fens, ply - 1) : null;
  return now && now.name !== before?.name ? now.name : null;
}

// Info-Fenster im Brett, sobald der Zug ganz zu Ende gelaufen ist: Partieende oder kurze Einblendung; danach der Name
// einer neu erreichten Eröffnung
function announce(move, game, ply) {
  const mine = landed, round = talkRound();
  const current = () => mine === landed && state.cursor === ply && chess === game && !learning();
  landed.then(() => {
    if (!current()) return;
    const result = resultOf(game, sides());
    if (result) {
      jot((game) => { game.end = result.kind; });
      hideEvent($('noticeEvent'));
      if (whyShow.active || coachShow.active) return;       // die Tafel hat das Brett schon; das Fenster kommt, wenn sie zugeht
      // Sieg (oder Matt in der Analyse): erst jubeln die Figuren des Siegers frei auf dem Brett und die des Verlierers
      // weinen, dann kommt das Fenster. Niederlage: Die eigenen Figuren weinen, die des Gegners jubeln dabei nicht
      const open = () => { if (current()) openResult(result); };
      const won = ['win', 'mate'].includes(result.kind);
      if (!((won || result.kind === 'lose') && board.celebrate(result.king === 'w' ? 'b' : 'w', open, { cheer: won }))) setTimeout(open, RESULT_DELAY);
      return;
    }
    const event = eventOf(move, game, state), name = newOpening(ply);
    // „Hilfen: immer“: Gleich folgt vielleicht eine Warnung. Die geht vor, darum sagt den Namen erst advise()
    const later = name && help() === 'always' && !computerTurn() && !puzzling(), opening = later ? null : name;
    if (later) opened = { round, text: openingSaid(name) };
    if (!event) { if (opening) tell(openingSaid(opening), 0.4, round, 3); return; }
    // wer gegen „Geübt“ oder stärker spielt, kennt die Regeln: nur den Namen, ohne Warten
    const full = (state.mode !== 'play' || friend() || state.level < KNOWS) && isNew(event.more);
    if (full && state.mode === 'play' && move.color === state.color) teaching = round;
    tell([!(full && event.alone) && event.name, full && event.more, event.check && event.name !== CHECK && CHECK, opening && openingSaid(opening)], event.check ? 0.9 : 0.4, round);
    // die Einblendung weicht dem Geschehen aus: Spielt es oben, steht sie unten
    const square = game.inCheck() ? game.findPiece({ type: 'k', color: game.turn() })[0] : move.to;
    if ($('promotion').hidden) showEvent($('noticeEvent'), event, { place: away(square), hold: speaking });
  });
}

// Die Einblendung weicht den Feldern aus, um die es geht
const away = (...squares) => eventPlace(squares.filter(Boolean).map(([, rank]) => (board.flipped ? rank - 1 : 8 - rank)), board.svg.clientWidth < 480);

const ownCounts = () => countGrades(state.grades, state.moves.length, ownMove);
// Ergebnis der Partie, wenn ihr Ende auf dem Brett steht: matt, remis oder aufgegeben
const endOf = () => (atEnd() ? resultOf(chess, sides()) || (resigned() ? resignResult(resigned(), state.color) : null) : null);

function openResult(result) {
  if (whyShow.active || coachShow.active) return;         // die Auflösung läuft schon (Knopf in der Tafel); danach kommt das Fenster
  quiet(true);
  tell(result.say, result.kind === 'draw' ? 0.6 : 1.4);      // zuerst klingt die Fanfare aus
  showEnd(result);
}

function showEnd(result) {
  const won = result.kind === 'win' || result.kind === 'mate', why = whyOver(chess, sides());
  const winner = result.king === 'w' ? 'b' : 'w';
  showResult($('noticeResult'), result, {
    image: pieceImage(won ? winner : result.king, 'k'),
    // gewonnen (oder matt in der Analyse): die Figuren der Gewinnerseite tanzen, der König in der Mitte
    dancers: won ? danceRow('k').map((type) => pieceImage(winner, type)) : [],
    // verloren (matt oder aufgegeben): eine Reihe der eigenen Figuren weint, der König in der Mitte
    weepers: result.kind === 'lose' ? { sheet: pixelSheet, color: result.king, types: danceRow('k') } : null,
    count: ownCounts(),
    note: endNote(),
    beside: document.querySelector('.explain-slot'),
    actions: [
      // der zweite Versuch aus dem Rückblick hat die Partie gleich beendet
      ...(previous ? [{ label: t('Zurück zur alten Partie'), run: () => bringBack(previous) }] : []),
      { label: t('Neue Partie'), run: () => $('newButton').click() },
      ...(why ? [{ label: why.title, run: showWhy }] : []),
      ...(moments().length ? [momentsAction()] : []),
      ...(previous ? [] : [{ label: t('Partie ansehen'), run: () => { state.mode = 'analyse'; goTo(0); toast(t('Mit ↷ gehst du Zug für Zug durch die Partie.')); } }]),
    ],
  });
  showCoach($('noticeResult'));
}

// Ein Gedanke aus Chessies Heft im Schlussfenster, nur gegen Chessie: was öfter geschah, mit dem Knopf zur Lektion, oder ein Lob
function endNote() {
  if (state.mode !== 'play' || friend() || !endOf()) return null;
  const moves = state.moves.map((uci, i) => new Chess(fens[i]).move(fromUci(uci))), thought = closing(book.games, state.game, { fell: fallen(moves, state.color), kept: (ply) => isNotable(state.grades[ply]?.grade) }), note = closingNote(thought);
  const told = thought?.kind === 'again' ? thought.theme : undefined;
  if (book.game(state.game) && book.game(state.game).told !== told) book.change(state.game, {}, (game) => { game.told = told; });
  return note && { ...note, action: note.lesson ? { label: tr`Lektion dazu: „${LESSONS.find(({ id }) => id === note.lesson).title}“`, run: () => toLesson(note.lesson) } : null };
}

const momentsLabel = () => (moments().length > 1 ? t('Wichtigste Momente') : t('Wichtigster Moment'));
const momentsAction = () => ({ key: 'moments', label: momentsLabel(), run: () => review(moments()) });
// das Schlussfenster geht auf langsamen Geräten auf, bevor der letzte Zug eingestuft ist: Zahlen und Knopf nachtragen
function completeEnd() {
  setCounts($('noticeResult'), ownCounts());
  setNote($('noticeResult'), endNote(), true);
  if (moments().length) addAction($('noticeResult'), momentsAction(), t('Partie ansehen'));
  if (!$('noticeResult').hidden) showCoach($('noticeResult'));
}

function goTo(cursor) {
  const next = Math.max(0, Math.min(state.moves.length, cursor));
  if (next === state.cursor) return;
  quiet();
  echo = 0;
  hideEvent($('noticeEvent'));
  motion?.skip?.();
  // über mehrere Züge: nur der letzte Schritt läuft sichtbar
  const prev = fens[next > state.cursor ? next - 1 : next + 1];
  motion = { kind: 'fast', prev, ...shotCues(prev.split(' ')[1]) };
  state.cursor = next;
  rebuild();
  refresh();
}

// beim Spielen immer bis zum eigenen Zug zurück (sonst zieht der Computer sofort wieder); gibt es keinen, bleibt alles stehen
function stepTarget(direction) {
  if (quest) return state.cursor;
  let next = state.cursor + direction;
  // gegen ein Gegenüber zieht niemand von selbst: dort geht es Zug für Zug
  if (state.mode === 'play' && !engineError && !friend()) {
    while (next >= 0 && next < state.moves.length && fens[next].split(' ')[1] !== state.color) next += direction;
  }
  return next < 0 || next > state.moves.length ? state.cursor : next;
}
const step = (direction) => goTo(stepTarget(direction));

function newGame(startFen = START_FEN, moves = []) {
  previous = tried = null;
  Object.assign(state, { startFen, moves, cursor: moves.length, grades: {}, rival: [], mating: '', game: 0 });
  asked = '';
  landed = Promise.resolve();
  quiet();
  echo = 0;
  variety.clear();
  advised = '';
  praised = -9;
  hideEvent($('noticeEvent'));
  rebuild();
  refresh();
}

// ---------- Ablauf je Stellung ----------
// Wer aus der Erklärung in eine Lektion geht, findet sie danach wieder: nach so vielen Zügen, 0 für keine
let resume = 0;
async function refresh(byPlayer = false) {
  const id = ++turnId;
  const current = () => id === turnId;
  closePromotion();
  $('typeError').textContent = '';
  if (!engine.failed) engineError = '';                     // nach einem Absturz ist Stockfish neu gestartet
  hideResult($('noticeResult'));
  pressed('else');
  whyShow.stop();
  coachShow.stop();
  if (waiting && learning()) resume = state.cursor;
  waiting = null;
  asking = false;
  shown = '';
  // die Hilfe beim Mattsetzen bleibt stehen, während Chessie zieht und rechnet
  if (mating(!computerTurn())) coachShow.begin([computerTurn() ? { title: t('Chessie ist am Zug'), text: t('Danach kommt dein nächster Zug.'), say: [] } : { title: t('Einen Moment …'), text: t('Chessie sucht deinen nächsten Zug zum Matt.'), say: [] }], { head: () => t('Mattsetzen'), trying: true, actions: [{ label: t('Allein weiterspielen'), run: endMating }] });
  if (quest) showQuest();
  findOffer();
  if (!byPlayer) { retry = quest ? 0 : -1; helped = given = false; }
  tipStage = 0; focusRank = 0; hoverRank = null; threat = null;
  thinking = !chess.isGameOver();
  engine.cancel();
  save();
  if (learn.active && !learning()) learn.leave();
  if (!learning()) fromGame = false;
  $('lessonReturn').hidden = !fromGame;
  drawHeft();
  draw();
  if (learning()) return;
  const back = resume > 0 && resume === state.cursor && atEnd() && coaching();
  resume = 0;
  try {
    if (quest) { await judgeQuest(current); return; }
    if (byPlayer || needsGrade()) await gradeLastMove(current, byPlayer);
    if (!current() || chess.isGameOver()) { if (current()) { thinking = false; draw(); completeEnd(); } return; }
    // bei „Hilfen: immer“ stand der bessere Zug schon da: Wer ihn auslässt, wird nicht angehalten, solange nichts verloren ist
    if (back || (byPlayer && coaching() && stopsFor(state.grades, state.cursor - 1, help() === 'always'))) {
      state.grades[state.cursor - 1].stopped = true;
      await explainLast(current, back);
      if (!current()) return;
    } else comment(byPlayer);
    if (byPlayer) { retry = -1; helped = given = false; }
    if (computerTurn()) {
      if (atEnd() && !friend()) await computerMove(current);
      else { thinking = false; draw(); }
      return;
    }
    // ohne Hilfen braucht es nur die Bewertung, um den nächsten Zug einzustufen
    const helping = help() !== 'off';
    await analyse(state.cursor, helping || mating() ? THINK_MS : GRADE_MS, current);
    if (!current()) return;
    if (isOn() && helping) { variety.begin(); prepare([...Object.entries(LEADS).flatMap(([key, texts]) => ((state.mode === 'analyse' ? key === 'best' || key === (chess.turn() === 'w' ? 'b' : 'w') : key === 'w' || key === 'b') ? [] : texts)), ...tipPhrases(), ...movePhrases(0, { asked: revealed() ? false : true })]); }
    if (helping) await findThreat(current);
    // erst wenn alles feststeht und die Figur des Gegners steht, kommen Pfeile, Rangliste und Erklärung auf einmal
    await Promise.race([landed, new Promise((resolve) => setTimeout(resolve, 2500))]);
    if (!current()) return;
    thinking = false;
    draw();
    if (coachShow.holds || asking) return;                  // während einer Vorführung redet sie nicht dazwischen
    if ((mating() && showMate()) || offerMate()) return;
    if (threatShown() && !puzzling() && !(threat.small && help() === 'always')) sfx('threat');
    advise();
  } catch (error) {
    if (!engine.failed) { console.warn('Stockfish neu gestartet:', error.message); if (current()) refresh(); return; }
    engineError = t('Der Schachcomputer lässt sich nicht laden. Du kannst trotzdem ziehen, aber ohne Tipps und ohne Chessie als Gegner.');
    console.error(error);
    if (current() && quest) { endQuest(); return; }
    if (current()) { thinking = false; draw(); }
  }
}

// Rangliste für die Stellung nach index Zügen; nimmt ein vorhandenes Ergebnis, wenn es mindestens so lange gerechnet ist.
// Schwächere Zwischenstände verdrängen nie ein tieferes Ergebnis
async function analyse(index, movetime, current) {
  const fen = fens[index], known = analysis.get(fen);
  const legal = new Chess(fen).moves().length;
  if (known?.time >= movetime && known.length >= Math.min(5, legal)) return known;
  const keep = (lines) => { if (lines.length && depthOf(lines) >= depthOf(analysis.get(fen))) analysis.set(fen, freeFirst(fen, queenFirst(lines))); };
  const result = await engine.search({
    fen: state.startFen, moves: state.moves.slice(0, index), multipv: 5, moveCount: legal, movetime,
    onInfo: (lines) => { if (current()) keep(lines); },
  });
  keep(result.lines);
  if (!result.aborted && analysis.has(fen)) analysis.get(fen).time = movetime;
  return analysis.get(fen) || [];
}

// In der Analyse zählen beide Seiten, ausser was Chessie in der Partie selbst gezogen hat: Ihre Ausrutscher sind je nach
// Spielstärke Absicht
const ownMove = (index) => index >= 0 && (state.mode === 'analyse' ? !state.rival.includes(index) : fens[index].split(' ')[1] === state.color);
const needsGrade = () => state.mode === 'analyse' && ownMove(state.cursor - 1) && !state.grades[state.cursor - 1];

// Was zu einem Zug, der nicht einfach gut war, in Worten dasteht
const reasonsFor = ({ grade, piece, free, fades }, { best, line, before, uci, last, main, whyBest }) => (grade !== 'found' ? (piece || (free && !fades) ? namesPiece(main, before, best, whyBest) : [main].filter(Boolean)) : best.pv[0] === uci ? whyBest : explainMove(before, line, { best, last }).slice(0, 2));
// loss: ungerundet; named: gegen Chessie steht „Du“ in „Vorher: … Jetzt: …“, sonst die Farbe
function wordsFor(record, facts, why = reasonsFor(record, facts)) {
  const { grade } = record, { best, score, reply, before, uci, played, reason, loss, named } = facts, better = new Chess(before).move(fromUci(best.pv[0]));
  return {
    better: germanSan(better.san), betterPhrase: movePhrase(better), why: why.map(({ trap, text, say, ...more }) => ({ text, say, ...(trap && { trap }), ...extras(more) })),
    reason: ['inaccuracy', 'mistake', 'blunder'].includes(grade) ? reason : null, ...(priceOf(grade, reason, before, uci, reply) && { price: reason }),
    ...((grade === 'blunder' || loss >= MUCH) && { shift: [best, score].map((side) => scoreWords(forWhite(side, played.color), named)) }),
  };
}

// Nach einem Wechsel DE | EN stehen die Sätze der gespeicherten Partie noch in der anderen Sprache. Aus den gemerkten Zugfolgen (calc)
// entstehen sie neu, ohne Schachcomputer. Einstufungen aus der Zeit davor haben keine und fallen weg. Gerechnet wird mit der Partie vom
// Anfang: Beginnt währenddessen eine neue, lässt sich die alte noch zurückholen
async function respell() {
  const { grades } = state, moves = [...state.moves], places = [...fens];
  for (const [key, record] of Object.entries(grades)) if (record.betterUci && !record.calc?.best) delete grades[key];
  respelling++;
  for (const [key, record] of Object.entries(grades)) {
    if (!record.betterUci) continue;
    await pause(0);
    try { inThisLanguage(record, Number(key), moves, places); } catch { if (grades[key] === record) delete grades[key]; }
  }
  respelling--;
  save();
  draw();
}
function inThisLanguage(record, index, moves, places) {
  const uci = moves[index], { best, reply, score } = record.calc;
  const before = places[index], played = new Chess(before).move(fromUci(uci)), last = index ? new Chess(places[index - 1]).move(fromUci(moves[index - 1])) : null, bad = record.grade !== 'found';
  const reason = reply && bad ? settled(explainMistake(places[index + 1], reply, played), before, uci, best, reply, last) : null;
  Object.assign(record, wordsFor(record, { ...record.calc, before, uci, last, played, reason, main: bad ? mainReason(before, uci, best, reply || null, { last }) : null, whyBest: explainMove(before, best, { best, last }).slice(0, 2), score, loss: record.shift ? MUCH : 0 }));
}

// eigenen Zug einstufen: Bewertung vorher (beste Wahl) gegen nachher
async function gradeLastMove(current, aloud = false) {
  const index = state.cursor - 1;
  const uci = state.moves[index];
  const before = fens[index], after = fens[index + 1];
  let lines = analysis.get(before) || [];
  if (depthOf(lines) < MIN_DEPTH) lines = await analyse(index, GRADE_MS, current);
  if (!current() || !lines.length) return;
  lines = asRated(lines, uci);
  let reply = null, score;
  if (chess.isCheckmate()) score = { mate: 1 };
  else if (chess.isGameOver()) score = { cp: 0 };
  else {
    // in der Analyse ist das zugleich die Rangliste der neuen Stellung: nur einmal rechnen, dafür lange genug
    const found = await analyse(index + 1, state.mode === 'analyse' && help() !== 'off' ? THINK_MS : GRADE_MS, current);
    if (!current() || !found.length) return;
    [reply] = asRated(found);
    score = flip(reply);
  }
  // Hat der Gegner mit seinem Zug etwas geschenkt? Dazu die Gewinnchance davor; meist ist sie noch vom letzten Zug bekannt
  let earlier = null;
  if (index > 1) {
    const past = depthOf(analysis.get(fens[index - 1])) >= MIN_DEPTH ? analysis.get(fens[index - 1]) : await analyse(index - 1, GRADE_MS, current);
    if (!current()) return;
    if (past.length) earlier = 100 - winChance(asRated(past)[0]);
  }
  const best = lines[0], mated = chess.isCheckmate(), isBest = best.pv[0] === uci || mated;
  const played = new Chess(before).move(fromUci(uci)), last = index ? new Chess(fens[index - 1]).move(fromUci(state.moves[index - 1])) : null;
  const won = prizeOf(before, uci, reply, last), offer = offerOf(before, uci, best, reply, last), cost = moveCost(before, uci, best, reply), judged = gradeMove(best, score, { isBest, earlier, level: state.level, won, offer, ...cost }), { loss, mate, free, behind, offered, gifted } = judged;
  const whyBest = explainMove(before, best, { best, last }).slice(0, 2);
  let reason = reply ? explainMistake(after, reply, played) : null, grade = tellable(judged.grade, { why: whyBest, reason, mate, loss, left: unanswered(uci, best, last), ...cost });
  // eigener Schritt, damit auf langsamen Handys nichts stockt
  let main = null;
  if (!['good', 'best', 'found'].includes(grade)) {
    await pause(0);
    if (!current()) return;
    main = mainReason(before, uci, best, reply, { last });
    reason = settled(reason, before, uci, best, reply, last);
    grade = explained(grade, { main, reason, mate, loss, lost: cost.lost, had: winChance(best) });
  }
  // stand der Zug schon da (Tipp, „Hilfen: immer“), hat man ihn nicht selbst gesehen
  if (aloud && helped && grade === 'found') grade = isBest ? 'best' : 'good';
  if (proposed.has(`${before} ${uci}`) && !['good', 'best', 'found'].includes(grade)) grade = 'good';
  const record = state.grades[index] = { grade, loss: Math.round(loss), ...(best.mate > 0 && { away: best.mate }), ...(mate && { mate }), ...(free && grade === 'missed' && { free, ...(keptGain(before, best.pv) < 2 && { fades: true }) }), ...(behind && grade === 'mistake' && { behind }), ...(overlooked(grade, { free, offered, reason, main }) && keptGain(before, best.pv) >= 2 && { piece: true }), ...(grade === 'found' && { won }) };
  if (!['good', 'best'].includes(grade)) {
    // gelobt wird der gespielte Zug, auch wenn er nicht unter den berechneten war
    // (Stockfish zählt ein Matt ab dem Gegenzug; mitgezählt wird der eigene Zug)
    const own = { ...score, ...(score.mate > 0 && !mated && { mate: score.mate + 1 }), pv: [uci, ...(reply?.pv || [])] };
    const line = grade === 'found' && best.pv[0] !== uci ? lines.find(({ pv }) => pv[0] === uci) || own : null, calc = { best, score, ...(reply && { reply }), ...(line && { line }), named: opponentNamed() };
    const facts = { ...calc, before, uci, last, played, main, reason, whyBest, loss }, why = reasonsFor(record, facts);
    Object.assign(record, {
      betterUci: best.pv[0], gifted, ...(severalGood(lines) && !['mate', 'forced-mate', 'wins'].includes(why[0]?.kind) && { many: true }),
      reply: reply?.pv[0] || '', still: winChance(score) >= SAFE, calc, ...wordsFor(record, facts, why),
    });
  }
  if (aloud) {
    const theme = themeOf({ ...record, reason, main, left: unanswered(uci, best, last), ...cost }), repeated = tried?.index === index && tried.uci === uci;
    jot((game) => noteMove(game, { ply: index, fen: before, move: moveNumber(index), own: fens.slice(0, state.moves.length).filter((_, i) => ownMove(i)).length, theme, grade, depth: [depthOf(lines), depthOf(analysis.get(after))], ms: Math.round(performance.now() - playedAt), same: Boolean(theme) && (repeated || sameThreat(state.grades, index)), retried: retry === index && !helped, over: chess.isGameOver() }));
  }
  // Ungenaues steht nur da; mit „Hilfen aus“ klingt nur, was auch erklärt wird, und das Lob
  const tone = retriedWell(index) ? 'best' : { found: 'best', best: 'best', missed: 'missed', mistake: 'mistake', blunder: 'blunder' }[grade];
  const heard = !given && (help() !== 'off' || (coaching() && (retriedWell(index) || (isNotable(grade) ? stopsFor(state.grades, index) : grade !== 'best'))));
  // erst nach dem Aufsetzen; Schach und Partieende gehen vor
  if (aloud && tone && heard) landed.then(() => afterSound(tone, index + 1, 200));
  save();
  draw();
}

async function computerMove(current) {
  const level = LEVELS[state.level];
  const started = Date.now();
  const legal = chess.moves({ verbose: true }).map(uciOf);
  const result = await engine.search({ fen: state.startFen, moves: state.moves.slice(0, state.cursor), multipv: level.multipv, moveCount: legal.length, movetime: level.movetime, elo: level.elo || 0 });
  if (!current() || result.aborted) return;
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, REPLY_DELAY - (Date.now() - started))));
  // erklärt die Stimme gerade zum ersten Mal eine Regel (Schach, Rochade …), zieht Chessie erst danach
  if (teaching === talkRound()) await Promise.race([spoken(), pause(LESSON_WAIT)]);
  if (!current()) return;
  play(pickMove(level, result.lines, legal, result.best), false);
}

async function findThreat(current) {
  const fen = nullMoveFen(chess.fen());
  const now = linesNow()[0];
  // wer selbst mattsetzt, muss keine Drohung fürchten
  if (!fen || !now || now.mate > 0 || !new Chess(fen).moves().length) return;
  const result = await engine.search({ fen, movetime: THREAT_MS });
  if (!current() || result.aborted || !result.lines.length) return;
  threat = explainThreat(fen, now, result.lines[0]);
  if (threat && harmless(chess.fen(), linesNow(), threat)) threat = null;
  if (threat) {
    const move = new Chess(fen).move(fromUci(threat.uci));
    threat.san = germanSan(move.san);
    threat.phrase = movePhrase(move);
  }
}

// ---------- Partie gegen ein Gegenüber ----------
function keepRoom(room) {
  try { if (room) localStorage.setItem(ROOM, JSON.stringify(room)); else localStorage.removeItem(ROOM); } catch { /* ohne Speicher: nur bis zum Neuladen */ }
}

function savedRoom() {
  try { const room = JSON.parse(localStorage.getItem(ROOM)); return room && CODE.test(room.code) && TOKEN.test(room.token) ? room : null; } catch { return null; }
}

// neue Partie gegen ein Gegenüber: neuer Raum, neuer Link; die gewählte Farbe ist der Wunsch
function startRoom() {
  const room = { code: newCode(), token: newToken(), color: state.color };
  keepRoom(room);
  lastRoom = null;
  joining = false;
  online.open(room);
  newGame();
}

function leaveRoom() {
  online.stop();
  keepRoom(null);
  lastRoom = null;
}

// über einen Einladungslink gekommen; derselbe Link noch einmal (eigener Schlüssel gespeichert) führt die Partie weiter
function joinRoom(code) {
  const saved = savedRoom(), again = saved?.code === code;
  const room = again ? saved : { code, token: newToken() };
  keepRoom(room);
  state.mode = 'play';
  lastRoom = null;
  joining = !again;
  if (!again) Object.assign(state, { startFen: START_FEN, moves: [], cursor: 0, grades: {}, rival: [] });
  online.open(room);
}

// neuer Stand des Spielraums: eigene Farbe, Züge, ob das Gegenüber da ist, Aufgabe
function syncRoom(room) {
  const before = lastRoom;
  lastRoom = room;
  if (room.you !== state.color) { state.color = room.you; state.flipped = false; keepRoom({ ...online.room, color: room.you }); save(); }
  if (state.mode !== 'play') return;                       // gilt, sobald man zurück beim Spielen ist (Knopf „Spielen“)
  if (joining) { joining = false; toast(tr`Du spielst ${SIDE[room.you]}.`); }
  if (room.seated.w && room.seated.b && before && !(before.seated.w && before.seated.b)) { fanfare(); toast(FRIEND.joined); quiet(); tell(FRIEND.joined, 0.3); }
  adoptRoom(room);
  if (room.error && room.error !== 'stale') toast(t('Dein Zug ist nicht angekommen. Die Partie steht wieder so wie beim Gegenüber.'));
  if (room.resigned && before && !before.resigned) resignedNow(room.resigned);
}

// Züge des Spielraums übernehmen; true, wenn sich die Partie geändert hat. Der neue Zug des Gegenübers läuft sichtbar übers
// Brett, wenn man gerade beim letzten Zug steht; sonst bleibt der Rückblick stehen
function adoptRoom(room) {
  const moves = room.moves;
  let keep = 0;
  if (room.startFen === state.startFen) while (keep < state.moves.length && keep < moves.length && state.moves[keep] === moves[keep]) keep++;
  if (keep === state.moves.length && keep === moves.length) { draw(); return false; }
  if (keep === state.moves.length && moves.length === keep + 1 && atEnd()) { play(moves[keep], false); return true; }
  const end = atEnd();
  if (!end && moves.length > keep) toast(t('Dein Gegenüber hat gezogen. Mit ↷ kommst du zum letzten Zug.'));
  for (const key of Object.keys(state.grades)) if (Number(key) >= keep) delete state.grades[key];
  Object.assign(state, { startFen: room.startFen, moves: [...moves], rival: [], cursor: end ? moves.length : Math.min(state.cursor, keep) });
  rebuild();
  refresh();
  return true;
}

// jemand hat aufgegeben: Klang, die Figuren des Verlierers weinen (hat das Gegenüber aufgegeben, jubeln die eigenen dazu),
// dann das Fenster mit dem Ergebnis – wie nach einem Matt
function resignedNow(loser) {
  const result = resignResult(loser, state.color);
  quiet(true);
  hideEvent($('noticeEvent'));
  sfx(result.kind === 'win' ? 'win' : 'lose');
  endDue = state.moves.join();
  draw();
  const open = () => { if (friend() && resigned()) openResult(result); };
  if (!board.celebrate(loser === 'w' ? 'b' : 'w', open, { cheer: result.kind === 'win' })) setTimeout(open, RESULT_DELAY);
}

function onlineHint() {
  if (online.status === 'full') return t('In dieser Partie spielen schon zwei. Lass dir einen neuen Link schicken.');
  if (online.status === 'gone') return t('Diese Partie ist abgelaufen. Mit „Neu“ startest du eine neue.');
  if (!online.ready) return online.status === 'lost' ? t('Die Verbindung ist unterbrochen. Chessie versucht es von selbst wieder.') : t('Chessie verbindet mit dem Spielraum …');
  if (!together()) return t('Schick die Einladung an die Person, gegen die du spielen willst. Sobald sie den Link öffnet, geht es los.');
  if (resigned() || chess.isGameOver()) return t('Die Partie ist zu Ende. Mit „Neu“ startest du eine neue, mit neuem Link.');
  if (!online.last.here[state.color === 'w' ? 'b' : 'w']) return t('Dein Gegenüber ist gerade nicht verbunden. Die Partie wartet.');
  return t('Partie gegen dein Gegenüber. Die Hilfen sind aus, damit es fair bleibt.');
}

const onlineRefusal = () => (atEnd() ? onlineHint() : t('Geh mit ↷ zum letzten Zug, dann kannst du ziehen.'));

// ---------- Anzeige ----------
function draw() {
  document.documentElement.dataset.view = state.mode;
  document.querySelectorAll('button[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
  drawOffer();
  hover.enabled = hoverPanel.enabled = relating();
  if (learning()) { endDue = null; verdict.clear(); learn.enter(); drawOpening(); shine(); return; }
  const last = state.cursor ? fromUci(state.moves[state.cursor - 1]) : null;
  const kings = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  const mate = chess.isCheckmate() ? kings : null;
  board.flip(state.mode === 'play' ? (state.color === 'b') !== state.flipped : state.flipped);
  if (coachShow.holds || coachShow.rolling) motion = null;  // die Vorführung zeigt ihre eigene Stellung
  else if (!stage.on) drawBoard(last, kings, mate);
  drawHover();
  describe();
  drawStatus();
  drawPlayers();
  drawMoves();
  drawExplain();
  drawFeedback();
  drawHistory();
  drawOpening();
  drawArrows();
  drawVerdict();
  whyShow.redraw();
  coachShow.redraw();
  stage.redraw();
  shine();
}

// Wo es nur mit einem Knopf weitergeht, leuchtet er (glow.js): die Einladung, solange das Gegenüber fehlt, und „Neu“, wenn
// die Partie zu Ende und ihr Schlussfenster zu ist (oder der Spielraum voll oder abgelaufen)
let endDue = null;            // die Partie, deren Schlussfenster gleich aufgeht (zuerst jubeln die Figuren)
function shine() {
  const game = state.moves.join(), idle = state.mode === 'play' && !coachShow.active && !whyShow.active && $('noticeResult').hidden;
  if (!$('noticeResult').hidden || !endOf()) endDue = null;      // offen oder zurückgenommen: Es geht nicht mehr gleich auf
  const over = (endDue !== game && endOf()) || (friend() && ['full', 'gone'].includes(online.status));
  glow('invite', idle && friend() && online.ready && !together() ? $('friendLink') : null, { key: online.room?.code });
  glow('fresh', idle && over ? $('newButton') : null, { key: game });
  seatOpening();
  // solange die Figuren jubeln, bleibt es dunkel: Der Knopf leuchtet erst mit dem Schlussfenster (Schäfermatt)
  glow('opening', field.wantsGlow && endDue !== game && fieldSeat.knob.getClientRects().length ? fieldSeat.knob : null, { key: field.glowKey });
}

function drawBoard(last, kings, mate) {
  const keep = board.selected, dragging = board.drag;
  // ein Zug, der auf das Ende der Vorführung gewartet hat und inzwischen überholt ist (neue Partie), läuft nicht mehr
  const stale = Boolean(motion?.to) && motion.to !== chess.fen(), moving = stale ? null : motion;
  if (stale) motion.skip();
  motion = null;
  if (board.shownFen !== chess.fen()) {
    // steht noch nicht die Stellung vor dem Zug da (Sprung in der Zugliste), kommt sie zuerst still aufs Brett
    if (moving && board.shownFen && board.shownFen !== moving.prev) board.setPosition(new Chess(moving.prev).board());
    board.setPosition(chess.board(), { last: last ? [last.from, last.to] : [], check: kings, mate, attack: mate ? chess.attackers(mate, chess.turn() === 'w' ? 'b' : 'w') : [], motion: board.shownFen ? moving?.kind : null, onLand: moving?.land, onCue: moving?.cue });
    board.shownFen = chess.fen();
    showPieceHelp(null);
  } else if (!dragging) { board.selected = keep; board.drawMarks(); }
}

// Für Vorleseprogramme: die Stellung in Worten beim Brett, und Chessies Zug, sobald er gespielt ist
const saidMove = { at: '' };
function describe() {
  const men = (color) => `${SIDE[color]}: ${['k', 'q', 'r', 'b', 'n', 'p'].flatMap((type) => { const at = chess.findPiece({ type, color }); return at.length ? `${at.length > 1 ? (isEnglish() ? { r: 'Rooks', b: 'Bishops', n: 'Knights', p: 'Pawns', q: 'Queens' } : { r: 'Türme', b: 'Läufer', n: 'Springer', p: 'Bauern', q: 'Damen' })[type] : PIECE[type].name} ${at.join(', ')}` : []; }).join('; ')}.`;
  $('boardWords').textContent = `${men(state.color)} ${men(state.color === 'w' ? 'b' : 'w')}`;
  const index = state.cursor - 1, at = `${index} ${state.moves[index]}`;
  if (index < 0 || at === saidMove.at) return;
  saidMove.at = at;
  if (state.mode === 'play' && !ownMove(index)) $('moveWords').textContent = deedTexts(new Chess(fens[index]).move(fromUci(state.moves[index])), friend() ? t('Dein Gegenüber') : 'Chessie').join(' ');
}

function drawStatus() {
  const side = SIDE[chess.turn()];
  let text;
  if (chess.isCheckmate()) text = tr`Schachmatt! ${SIDE[chess.turn() === 'w' ? 'b' : 'w']} gewinnt.`;
  else if (chess.isStalemate()) text = tr`Patt: ${side} hat keinen erlaubten Zug. Die Partie ist Remis.`;
  else if (chess.isInsufficientMaterial()) text = t('Remis: Mit diesen Figuren kann niemand mehr mattsetzen.');
  else if (chess.isThreefoldRepetition()) text = t('Remis: Die Stellung stand dreimal auf dem Brett.');
  else if (chess.isDraw()) text = t('Remis nach der 50-Züge-Regel.');
  else if (friend() && resigned()) text = resigned() === state.color ? t('Du hast aufgegeben.') : t('Dein Gegenüber hat aufgegeben. Du gewinnst!');
  else if (friend() && !atEnd()) text = t('Rückblick: Mit ↷ geht es zurück zum letzten Zug.');
  else if (friend() && !online.ready) text = { full: t('Diese Partie ist schon voll.'), gone: t('Diese Partie gibt es nicht mehr.'), lost: t('Verbindung unterbrochen …') }[online.status] || t('Verbinde …');
  else if (friend() && !together()) text = t('Warte auf dein Gegenüber …');
  else if (friend() && computerTurn()) text = t('Dein Gegenüber ist am Zug.');
  else if (quest) text = quest.done ? t('Die neue Partie wartet auf dich.') : state.cursor ? t('Chessie überlegt …') : t('Du bist am Zug.');
  else if (retry >= 0 && retry === state.cursor) text = t('Zweiter Versuch: Du bist am Zug.');
  else if (state.mode === 'play' && !atEnd()) text = computerTurn() ? t('Rückblick: Hier war Chessie am Zug.') : t('Rückblick: Ziehst du hier, geht die Partie ab dieser Stellung weiter.');
  else if (state.mode === 'play' && engineError) text = tr`${side} ist am Zug. Du ziehst beide Seiten.`;
  else if (waiting) text = coachShow.active ? t('Chessie wartet. Wähle, wie es weitergeht.') : t('Chessie überlegt …');
  else if (computerTurn()) text = engine.slow ? LOADING : t('Chessie überlegt …');
  else if (state.mode === 'play') text = chess.inCheck() ? t('Schach! Du musst deinen König retten.') : t('Du bist am Zug.');
  else text = `${tr`${side} ist am Zug.`}${chess.inCheck() ? ` ${t('Schach!')}` : ''}`;
  if ($('status').textContent !== text) $('status').textContent = text;
  $('resumeButton').hidden = !reviewing() || friend();
  // beim Spielen auch Gegner, Stärke und Farbe; gegen ein Gegenüber weder Stärke noch Hilfen, die Farbe steht fest
  const playing = state.mode === 'play';
  $('opponentLabel').hidden = !playing || !SERVER;
  $('levelLabel').hidden = !playing || friend();
  $('colorLabel').hidden = !playing;
  $('helpLabel').hidden = friend();
  $('coachLabel').hidden = !playing || friend();
  $('coachToggle').checked = state.coach;
  $('relationsLabel').hidden = friend();
  $('relationsToggle').checked = state.relations;
  $('opponentSelect').value = friend() ? 'friend' : 'stockfish';
  $('colorSelect').disabled = friend();
  $('friendBox').hidden = !friend();
  $('friendLink').hidden = together();
  $('friendResign').disabled = !online.ready || !together() || Boolean(resigned()) || chess.isGameOver();
  $('levelSelect').value = String(state.level);
  $('colorSelect').value = state.color;
  $('helpSelect').value = help();
  $('levelHint').textContent = friend() ? onlineHint() : engineError || (state.mode === 'play' ? tr`Stufe ${LEVELS[state.level].name}: ${LEVELS[state.level].hint}.` : t('Du ziehst beide Seiten.'));
  $('undoButton').disabled = stepTarget(-1) === state.cursor;
  $('redoButton').disabled = atEnd();
}

function drawPlayers() {
  const top = board.flipped ? 'w' : 'b';
  const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const onBoard = { w: {}, b: {} };
  for (const piece of chess.board().flat()) if (piece) onBoard[piece.color][piece.type] = (onBoard[piece.color][piece.type] || 0) + 1;
  const worth = (color) => Object.entries(onBoard[color]).reduce((sum, [type, n]) => sum + (type === 'k' ? 0 : VALUE[type] * n), 0);
  for (const [id, color] of [['topPlayer', top], ['bottomPlayer', top === 'w' ? 'b' : 'w']]) {
    const enemy = color === 'w' ? 'b' : 'w';
    const away = !together() ? `· ${t('noch nicht da')}` : online.last.here[color] ? '' : `· ${t('nicht verbunden')}`;
    // reicht der Platz nicht, fällt die Farbe weg statt mitten im Wort abzubrechen (chessie.css)
    const who = (text, more = '') => `<span class="who">${text}</span> <span>(${SIDE[color]})</span>${more && ` <span>${more}</span>`}`;
    const rival = friend() ? who(t('Gegenüber'), away) : who('Chessie');
    const name = state.mode === 'play' ? (color === state.color ? who(t('Du')) : rival) : `<span class="who">${SIDE[color]}</span>`;
    let taken = '';
    // je Art eine Figur, daneben die Anzahl ab zwei: so überlappt nichts, und die Leiste bleibt auch bei vielen Schlägen kurz
    for (const type of ['q', 'r', 'b', 'n', 'p']) {
      const count = START[type] - (onBoard[enemy][type] || 0);
      if (count > 0) taken += `<span class="group"><img src="${pieceImage(enemy, type)}" alt="">${count > 1 ? `<i>${count}</i>` : ''}</span>`;
    }
    const lead = worth(color) - worth(enemy);
    $(id).innerHTML = `<strong class="${chess.turn() === color && !chess.isGameOver() ? 'turn' : ''}">${name}</strong><span class="captured"${taken ? ` title="${t('Geschlagene Figuren')}"` : ''}><span class="pieces">${taken}</span>${lead > 0 ? `<b>+${lead}</b>` : ''}</span>`;
  }
}

function drawMoves() {
  const lines = linesNow().slice(0, state.count);
  const over = chess.isGameOver();
  const waiting = revealed() && !over && thinking;
  const show = revealed() && !over && !thinking && !computerTurn();
  const bar = $('evalBar');
  const hold = waiting && bar.dataset.shown && !bar.classList.contains('progress');   // der Balken bleibt, bis die neue Bewertung feststeht
  bar.classList.remove('progress');
  const covered = help() === 'off' || !(show || over) || (!lines.length && !over);
  bar.classList.toggle('kept', help() !== 'off');
  bar.classList.toggle('covered', covered && !hold);
  bar.classList.toggle('flipped', board.flipped);
  if (!hold) bar.dataset.shown = covered ? '' : '1';
  if (hold) { /* unverändert */ } else if (!covered) {
    const white = over ? (chess.isCheckmate() ? { mate: chess.turn() === 'w' ? -1 : 1 } : { cp: 0 }) : forWhite(lines[0], chess.turn());
    const chance = winChance(white);
    bar.firstElementChild.style.width = `${chance}%`;
    bar.classList.toggle('black-ahead', chance < 50);
    const text = over ? (chess.isCheckmate() ? '#' : '½') : scoreText(white);
    bar.lastElementChild.textContent = text.replace('−', '').replace('+', '');
    bar.setAttribute('aria-label', over ? t('Partie beendet') : tr`Bewertung aus Sicht von ${SIDE[viewer()]} ${scoreText(forSide(lines[0], chess.turn(), viewer()))}: ${scoreWords(white, opponentNamed())}`);
  } else bar.setAttribute('aria-label', t('Bewertung verdeckt'));

  $('movesCard').hidden = help() === 'off' || over || reviewing() || Boolean(engineError);
  $('depth').textContent = show && lines.length ? scoreWords(forWhite(lines[0], chess.turn()), opponentNamed()) : waiting ? (engine.slow ? LOADING : t('Chessie rechnet …')) : '';
  $('depth').title = show && lines.length ? tr`Rechentiefe ${lines[0].depth}` : '';
  const button = $('tipButton');
  // ist Chessie am Zug, bleibt der Knopf blass stehen: Sonst hüpfen die Tafeln darunter bei jedem Zug
  // Drei Stufen mit demselben Knopf (und der Leertaste): Tipp, Zug zeigen, Zug ziehen. Gezogen wird der in der Rangliste gewählte
  // Zug (Wunsch des Nutzers, 27.12.2026)
  button.hidden = help() !== 'tip';
  button.disabled = computerTurn() || thinking || !lines.length;
  button.textContent = computerTurn() ? t('Chessie ist am Zug') : thinking || !lines.length ? (engine.slow ? LOADING : t('Chessie rechnet …')) : tipStage >= 2 ? (focusRank ? t('Diesen Zug ziehen') : t('Besten Zug ziehen')) : tipStage ? t('Zug zeigen') : t('Tipp zeigen');
  const tip = $('tipText');
  tip.hidden = !(help() === 'tip' && tipStage === 1);
  if (!tip.hidden && lines.length) tip.textContent = tipPhrases().join(' ');
  $('countLabel').hidden = !show && !waiting;
  $('countSelect').value = String(state.count);

  const listEl = $('bestMoves');
  if (!show) {
    // leere Zeilen halten den Platz frei, damit die Tafeln nicht bei jedem Zug springen
    const rows = waiting ? Math.min(state.count, computerTurn() ? 5 : chess.moves().length) : 0;
    listEl.innerHTML = Array.from({ length: rows }, (_, rank) => `<li aria-hidden="true"><button type="button" class="waiting" disabled><span class="swatch rank${rank + 1}"></span><strong>…</strong><span class="value"></span><span class="line"></span></button></li>`).join('');
    return;
  }
  const focused = document.activeElement?.closest?.('#bestMoves button')?.dataset.rank;
  listEl.replaceChildren(...lines.map((line, rank) => {
    const move = new Chess(chess.fen()).move(fromUci(line.pv[0]));
    const item = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.rank = rank;
    b.className = rank === focusRank ? 'current' : '';
    b.title = t('Anklicken: erklären. Doppelklick: spielen.');
    b.innerHTML = `<span class="swatch rank${rank + 1}"></span><strong>${germanSan(move.san)}</strong><span class="value" title="${tr`Bewertung aus Sicht von ${SIDE[viewer()]}: Plus ist gut für ${state.mode === 'play' && !engineError ? t('dich') : SIDE[viewer()]}`}">${scoreText(forSide(line, chess.turn(), viewer()))}</span><span class="line">${lineText(chess.fen(), line.pv, 6)}</span>`;
    item.append(b);
    return item;
  }));
  if (focused !== undefined) listEl.querySelector(`[data-rank="${focused}"]`)?.focus();
}

// Warum kann die Figur nicht ziehen?
function whyStuck(square) {
  const { type, color } = chess.get(square);
  if (color === chess.turn() && chess.inCheck()) return type === 'k' ? t('Der König steht im Schach und kann nicht ausweichen. Eine andere Figur muss helfen.') : t('Der König steht im Schach, und diese Figur kann ihn nicht retten.');
  if (type !== 'k') {
    const without = new Chess(chess.fen(), { skipValidation: true });
    without.remove(square);
    if (without.isAttacked(chess.findPiece({ type: 'k', color })[0], color === 'w' ? 'b' : 'w')) return t('Diese Figur ist gefesselt: Ginge sie weg, stünde der König im Schach.');
  }
  return t('Im Moment kann diese Figur nicht ziehen.');
}

// „Hilfen aus“: Die Tafel sagt nur, was der Gegner zuletzt getan hat
function rivalDeed() {
  const index = [state.cursor - 1, state.cursor - 2].find((one) => one >= 0 && !ownMove(one)), who = friend() ? t('Dein Gegenüber') : 'Chessie';
  if (index === undefined) return { title: t('Erklärung'), texts: [fens[0].split(' ')[1] === state.color ? t('Du fängst an. Klick eine Figur an, um ihre Züge zu sehen.') : tr`${who} fängt an. Klick eine Figur an, um ihre Züge zu sehen.`] };
  return { title: friend() ? t('Der letzte Zug deines Gegenübers') : t('Chessies letzter Zug'), texts: deedTexts(new Chess(fens[index]).move(fromUci(state.moves[index])), who, index === state.cursor - 1) };
}

function drawExplain() {
  const box = $('explain');
  const lines = linesNow().slice(0, state.count);
  // „Angriff und Deckung zeigen“ schreibt zur gewählten Figur selbst (hover-view.js): Darunter bleibt stehen, was vorher dastand, so behält die Tafel ihre Höhe
  const selected = !hoverLive && board.selected && chess.get(board.selected);
  const show = revealed() && !thinking && lines.length && !chess.isGameOver() && !computerTurn();
  const paragraphs = [], why = selected ? null : whyOver(chess, sides());
  let title = t('Erklärung');
  if (selected) {
    title = tr`So zieht ${PIECE[selected.type].der.replace('Der', 'der').replace('Die', 'die').replace('The', 'the')}`;
    paragraphs.push(HOW_IT_MOVES[selected.type]);
    const targets = movesFrom(board.selected);
    if (!targets.length) paragraphs.push(whyStuck(board.selected));
    else if (!targets[0].own && selected.color !== chess.turn()) paragraphs.push(t('Die blassen Punkte zeigen, wohin diese Figur ziehen könnte, wenn sie an der Reihe wäre.'));
  } else if (show) {
    const line = lines[Math.min(focusRank, lines.length - 1)];
    const move = new Chess(chess.fen()).move(fromUci(line.pv[0]));
    title = tr`Warum ${germanSan(move.san)}?`;
    if (threat?.mate) paragraphs.push(mateAnswer(chess.fen(), line, threat.uci, threat.san));
    else if (threatShown() && threatStays(chess.fen(), line.pv[0], threat.uci) && !isSharp(explainMove(chess.fen(), line, { best: lines[0], last: lastMove }))) paragraphs.push(tr`Die Drohung mit ${threat.san} bleibt danach bestehen. Kümmere dich im nächsten Zug darum.`);
    paragraphs.push(...explainMove(chess.fen(), line, { best: lines[0], last: lastMove }).map((why) => why.text));
    // nach dem Grund: „Denn …“ schliesst an die Überschrift an
    const falls = threat || focusRank || state.mode === 'analyse' || line.mate < 0 ? null : stillFalls(chess.fen(), line);
    if (falls) paragraphs.push(`${tr`Vorsicht, der Gegner kann danach trotzdem ${falls.san} spielen.`}${falls.say.length ? ` ${falls.say[0]}` : ''}`);
    if (line.pv.length > 1) paragraphs.push(tr`So könnte es weitergehen: ${lineText(chess.fen(), line.pv, 5)}`);
  } else if (why) title = why.title;
  else if (engineError && !chess.isGameOver()) paragraphs.push(t('Ohne den Schachcomputer gibt es keine Tipps. Klick eine Figur an, um ihre Züge zu sehen.'));
  else if (help() === 'off' && state.mode === 'play' && !chess.isGameOver()) { const deed = rivalDeed(); title = deed.title; paragraphs.push(...deed.texts); }
  else if (reviewing()) paragraphs.push(t('Klick eine Figur an: Die Punkte zeigen, wohin sie ziehen kann.'));
  else if (help() === 'always' && puzzling()) paragraphs.push(t('Such selbst nach einem besseren Zug. Kommst du nicht darauf, hilft dir der Knopf „Hinweis“.'));
  else if (revealed() && thinking) paragraphs.push(t('Einen Moment, Chessie rechnet noch.'));
  else if (help() === 'off' && !chess.isGameOver()) paragraphs.push(t('Die Hilfen sind aus. Klick eine Figur an, um ihre Züge zu sehen.'));
  else if (!chess.isGameOver()) paragraphs.push(tipStage ? t('Klick eine Figur an: Die Punkte zeigen, wohin sie ziehen kann. Mit „Zug zeigen“ hilft dir Chessie.') : t('Klick eine Figur an: Die Punkte zeigen, wohin sie ziehen kann. Mit „Tipp zeigen“ hilft dir Chessie.'));
  else paragraphs.push(t('Die Partie ist zu Ende. Mit ↶ kannst du sie Zug für Zug ansehen.'));
  const near = selected ? null : remisNear();
  if (near) paragraphs.unshift(near.text);
  $('explainTitle').textContent = title;
  // Handy hoch: Solange ein Zug gezeigt wird, steht die Tafel vor „Beste Züge“ (chessie.css). Sie bleibt dort auch beim Rechnen und
  // wenn eine Figur gewählt ist, damit nichts hin- und herspringt
  $('explainCard').classList.toggle('leads', revealed());
  seatTip();
  box.replaceChildren(...varyStarts(paragraphs).map((text) => { const p = document.createElement('p'); p.textContent = text; return p; }));
  // Matt oder Patt: die Auflösung zum Nachlesen, und auf Wunsch auf dem Brett
  if (why) {
    const list = document.createElement('ul'), button = document.createElement('button');
    list.className = 'why-list';
    for (const step of why.steps) { const item = document.createElement('li'), head = document.createElement('strong'); head.textContent = step.title; item.append(head, step.text); list.append(item); }
    button.type = 'button';
    button.textContent = t('Auf dem Brett zeigen');
    button.onclick = showWhy;
    box.append(list, button);
  }
  // Partie zu Ende: der Rückblick steht auch hier, wenn das Fenster schon zu ist
  if (endOf() && moments().length) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'moments';
    button.textContent = momentsLabel();
    button.onclick = () => review(moments());
    box.append(button);
  }
  $('threat').hidden = !threatShown();
  if (threatShown()) $('threat').textContent = tr`Achtung, der Gegner droht mit ${threat.san}. ${threat.text}`;
}

// gleich hält Chessie zu diesem Zug an, aber die Knöpfe stehen noch nicht da
const soon = (index) => state.mode === 'play' && coaching() && index === state.cursor - 1 && !coachShow.active && (Boolean(waiting) || (thinking && !state.grades[index].stopped && stopsFor(state.grades, index, help() === 'always')));
function drawFeedback() {
  let index = state.cursor - 1;
  if (state.mode === 'play' && index >= 0 && !ownMove(index)) index--;
  const grade = index >= 0 && ownMove(index) ? state.grades[index] : null;
  if (signAsked !== index) signAsked = -1;                  // beim nächsten Zug geht die Erklärung wieder zu
  $('feedbackCard').hidden = !grade || help() === 'off' || Boolean(quest);
  if (!grade || quest) return;
  const box = $('feedback');
  const { label, mark } = GRADES[grade.grade], asked = signAsked === index, held = box.contains(document.activeElement) && document.activeElement.matches('.grade-ask');
  box.innerHTML = `<p><strong>${sans[index]}</strong> <button type="button" class="grade-ask grade ${grade.grade}" aria-expanded="${asked}" title="${t('Was heisst das?')}">${mark} ${label}<span aria-hidden="true">?</span></button></p>${asked ? `<p class="grade-means">${MEANS[grade.grade]}</p>` : ''}`;
  const ask = box.querySelector('.grade-ask');
  ask.onclick = () => { signAsked = asked ? -1 : index; drawFeedback(); };
  if (held) ask.focus({ preventScroll: true });
  // bis die Erklärtafel kommt, steht hier nur das Urteil; solange sie läuft, verrät die Tafel nichts
  if (soon(index)) return;
  const secret = coachShow.active || waiting || retry >= 0;
  const luck = state.mode === 'play' && !friend() && state.cursor === index + 2 ? luckOf(state.grades, state.moves, fens, index) : null;
  for (const text of feedbackTexts({ ...momentOf(index), luck }, secret)) box.append(Object.assign(document.createElement('p'), { textContent: text }));
  if (secret || ['good', 'best'].includes(grade.grade)) return;
  const row = document.createElement('div');
  row.className = 'buttons';
  const button = (label, run) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = run; row.append(b); };
  if (grade.grade !== 'found' && !friend()) button(t('Zurücknehmen und besseren Zug zeigen'), () => { sound('undo'); goTo(index); tipStage = 2; draw(); showBoard(); tellBest(0.5); });
  if (grade.grade !== 'inaccuracy') button(t('Auf dem Brett zeigen'), () => { review([index]); drawFeedback(); });
  box.append(row);
}

function drawHistory() {
  const list = $('moveList');
  const rows = [];
  const first = fens[0].split(' ');
  const offset = first[1] === 'b' ? 1 : 0;
  sans.forEach((san, i) => {
    const slot = i + offset;
    if (slot % 2 === 0 || i === 0) {
      const row = document.createElement('li');
      row.innerHTML = `<span class="number">${Number(first[5]) + Math.floor(slot / 2)}.</span>${i === 0 && offset ? '<span class="note">…</span>' : ''}`;
      rows.push(row);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.ply = i + 1;
    b.className = i + 1 === state.cursor ? 'current' : '';
    const grade = state.grades[i];
    b.innerHTML = san + (grade && !['good', 'best'].includes(grade.grade) && help() !== 'off' ? `<span class="mark grade ${grade.grade}">${GRADES[grade.grade].mark}</span>` : '');
    rows[rows.length - 1].append(b);
  });
  list.replaceChildren(...rows);
  // Name der Eröffnung bis zur gezeigten Stellung (bleibt stehen, wenn die Partie danach eigene Wege geht)
  const opening = openingOf(fens, state.cursor), shown = $('opening');
  shown.hidden = !opening;
  if (opening) { shown.replaceChildren(Object.assign(document.createElement('strong'), { textContent: opening.name }), opening.idea); }
  toCurrentMove();
}
// der gezeigte Zug bleibt im Bild, auch wenn die Liste niedriger wird, weil darüber mehr Text steht (Schluss der Partie)
function toCurrentMove() {
  const list = $('moveList'), now = list.querySelector('.current');
  if (now) list.scrollTop = now.offsetTop - list.offsetTop - list.clientHeight / 2;
}

function drawArrows() {
  if (coachShow.holds || coachShow.rolling || stage.on) return;
  if (coachShow.arrows.length && !board.selected) { board.setArrows(coachShow.arrows); board.setHint([]); return; }
  const lines = linesNow().slice(0, state.count);
  const arrows = [];
  if (revealed() && !thinking && !chess.isGameOver() && !computerTurn() && !board.selected) {
    const active = hoverRank ?? (focusRank || null);
    lines.forEach((line, rank) => arrows.push({ ...fromUci(line.pv[0]), kind: `rank${rank + 1}`, faded: active !== null && active !== rank }));
  }
  if (!$('threat').hidden && !board.selected) arrows.unshift({ ...fromUci(threat.uci), kind: 'threat', faded: hoverRank !== null });
  board.setArrows(hoverLive ? [] : arrows);          // „Angriff und Deckung zeigen“: Solange eine Figur gezeigt wird, gehört das Brett ihren Linien
  const hint = coachShow.hint ? [coachShow.hint] : help() === 'tip' && tipStage === 1 && !thinking && lines.length ? [lines[0].pv[0].slice(0, 2)] : [];
  board.setHint(hint);
}

// Der Zug geht nicht: kurz sagen, warum. Zieht die Figur gar nicht so, hat man vielleicht nur daneben geklickt; dann kommt
// die Erklärung nur die ersten Male (oder wenn man die Figur wirklich dorthin gezogen hat)
function refuse(from, to, dragged) {
  const why = computerTurn() || waitingOnline() || chess.isGameOver() ? null : whyNot(chess, from, to);
  if (!why) return;
  const shape = why === 'shape', text = shape ? HOW_IT_MOVES[chess.get(from).type] : REFUSE[why];
  if (shape && !isNew(text) && !dragged) return;
  sound('illegal');
  decline(shape ? text : refuseText(why, guardOf(chess, from, to, why)?.square, why === 'castleMoved' ? whoMoved(from, to) : ''), [from, to, ...guarded(guardOf(chess, from, to, why))], text);
  point(guardOf(chess, from, to, why));
}

// Rochade verwirkt: 'king', 'rook' (dieser Turm) oder '', wenn die Partie es nicht zeigt (geladene Stellung)
function whoMoved(king, to) {
  const ours = chess.history({ verbose: true }).filter(({ color }) => color === chess.turn());
  return ours.some(({ piece }) => piece === 'k') ? 'king' : ours.some(({ piece, from }) => piece === 'r' && from === (to[0] === 'g' ? 'h' : 'a') + king[1]) ? 'rook' : '';
}

// Woher der König angegriffen ist oder wäre: Strahl und Kreuz, bis zum nächsten Klick, höchstens zweieinhalb Sekunden
const marks = new Marks(() => board);

// Urteil über den letzten eigenen Zug als kleines Schild am Feld, bis man wieder zieht; beim Blättern das des gezeigten Zugs.
// Die Erklärtafel zeichnet ihr eigenes. Ohne Hilfen und ohne „Fehler erklären“ steht nichts da
const verdict = new Marks(() => board);
function drawVerdict() {
  verdict.clear();
  if (hoverLive || stage.on || state.mode !== 'play' || friend() || !(coaching() || help() !== 'off') || coachShow.active || whyShow.active || asking || retry >= 0 || chess.isGameOver()) return;
  const index = [state.cursor - 1, state.cursor - 2].find((one) => one >= 0 && ownMove(one)), { grade } = state.grades[index] || {};
  if (!(isNotable(grade) || grade === 'found' || (grade === 'best' && help() !== 'off')) || chess.get(state.moves[index].slice(2, 4))?.color !== state.color) return;
  verdict.open(board);
  verdict.badge(signOf(index));
}
let marksTimer = 0;
function unpoint() { clearTimeout(marksTimer); marks.clear(); }
function point(guard) {
  unpoint();
  if (!guard) return;
  marks.open(board);
  marks.fill(guard.square, guard.shut ? 'why-shut check' : 'why-from check', guard.shut ? 0 : 5);
  marks.beam(guard.by, guard.square, 'check');
  if (guard.shut) marks.cross(guard.square);
  marksTimer = setTimeout(unpoint, POINT_MS);
}
document.addEventListener('pointerdown', unpoint, true);

// eine Figur angewählt, die gerade nicht ziehen darf, weil der König im Schach steht oder ohne sie im Schach stünde
function stuck(square) {
  const why = computerTurn() || waitingOnline() ? null : whyIdle(chess, square);
  if (why) { decline(REFUSE[why], [square, ...guarded(guardOf(chess, square, null, why))]); point(guardOf(chess, square, null, why)); }
}

const guarded = (guard) => (guard ? [guard.by, guard.square] : []);
function decline(text, squares, spoken = text) {
  clearTimeout(helpTimer);
  showEvent($('noticeEvent'), { title: t('Das geht nicht'), text: text.replace(t('Das geht nicht, sonst'), t('Sonst')) }, { place: away(...squares), hold: speaking });
  hurry();
  tell(spoken, 0.25, talkRound(), 2.5);
}

function showPieceHelp(square) {
  clearTimeout(helpTimer);
  if (square) coachShow.rest();
  if (square && chess.get(square)?.color === chess.turn() && !computerTurn() && !chess.isGameOver()) {
    sound('select');
    // wer gleich zieht, weiss es schon: Die Erklärung kommt erst, wenn die Figur eine Weile gewählt ist
    const how = HOW_IT_MOVES[chess.get(square).type], id = turnId;
    if (help() !== 'off') helpTimer = setTimeout(() => { if (id === turnId && board.selected === square && !speaking() && isNew(how)) tell(how, 0); }, HELP_DELAY);
  }
  drawExplain();
  drawArrows();
}

// „☰ Menü“ klappt über das Brett, statt es nach unten zu schieben: Der Rand unter der Kopfzeile nimmt zurück, was sie höher wird.
// Die Masse für die Brettgrösse (--topbar-…, shared/header.js misst sie erst im nächsten Bild) bleiben, wie sie vor dem Öffnen waren
function floatMenu() {
  const bar = document.querySelector('.topbar'), actions = bar.querySelector('.actions'), layout = document.querySelector('.chess-layout'), sizes = ['--topbar-h', '--topbar-hide'];
  const height = () => parseFloat(getComputedStyle(bar).height);
  let closed = 0;
  new ResizeObserver(() => {
    const open = actions.classList.contains('hdr-menu-open');
    if (open && !bar.style.marginBottom) for (const name of sizes) layout.style.setProperty(name, getComputedStyle(document.documentElement).getPropertyValue(name));
    if (!open) { closed = height(); for (const name of sizes) layout.style.removeProperty(name); }
    bar.style.marginBottom = open && closed ? `${closed - height()}px` : '';
    bar.classList.toggle('floating', open);
    bar.style.position = open && getComputedStyle(bar).position === 'static' ? 'relative' : open ? bar.style.position : '';
  }).observe(bar);
}

// Unterkante des Bretts samt Rahmen: Dort stehen die Buchstaben a bis h, und die Erklärung nennt Felder
const boardEnd = () => (document.querySelector('.board-rim') || document.querySelector('.board-wrap')).getBoundingClientRect().bottom;
// Oberkante des Rahmens: Er ist rundherum gleich dick, die Seite soll ihn oben nicht abschneiden
const boardStart = () => (document.querySelector('.board-rim') || document.querySelector('.board-wrap')).getBoundingClientRect().top;

// Rollt die Kopfzeile mit (Handy, grosse Schrift) und schneidet das Brett unten ab, beginnt die Seite beim Brett: beim Öffnen und
// nach dem Drehen, nicht beim Ändern der Schriftgrösse, sonst liefen die Knöpfe dafür weg
function frameBoard() {
  const by = Math.min(boardStart(), boardEnd() + 4 - innerHeight);
  if (by > 0) window.scrollBy(0, by);
}

// Am Handy stehen die Tafeln unter dem Brett: was dort ein Pfeil oder ein Feld zeigt, soll man auch sehen
function showBoard() {
  const wrap = document.querySelector('.board-wrap'), { top, bottom, height } = wrap.getBoundingClientRect();
  if (Math.min(bottom, innerHeight) - Math.max(top, 0) < height * 0.9) wrap.scrollIntoView({ block: 'nearest', behavior: state.motion ? 'smooth' : 'auto' });
}

// Neben dem Brett genügt es, dass die Tafel zu sehen ist. Darunter Brett und Erklärung zusammen ins Bild holen; reicht die Höhe nicht, geht die Erklärung mit ihren Knöpfen vor
function showCoach(strip = $('coach')) {
  const { right } = document.querySelector('.board-wrap').getBoundingClientRect(), top = boardStart(), end = boardEnd(), slot = strip.getBoundingClientRect(), { bottom } = slot;
  if (slot.left >= right - 2) {
    // Handy quer: auch die unterste Reihe des Bretts, soweit oben nichts verschwindet
    const free = Math.min(top, slot.top - 4), by = slot.top < 0 || bottom > innerHeight ? free : Math.max(0, Math.min(free, end + 4 - innerHeight));
    if (by) window.scrollBy({ top: by, behavior: state.motion ? 'smooth' : 'auto' });
    return;
  }
  const below = bottom + 6 - innerHeight, by = below > 0 ? below : top < 0 ? Math.max(top - 2, below) : 0;
  if (by) window.scrollBy({ top: by, behavior: state.motion ? 'smooth' : 'auto' });
}

// Handy und Tablet hoch (chessie.css --tip-up): Solange ein Zug gezeigt ist (.leads), steht „Warum …?“ vor „Beste Züge“, und der
// Tipp-Knopf sitzt oben in dieser Tafel statt in der Rangliste darunter. Umgehängt wird nur, wenn sich der Ort ändert, nicht bei jedem
// Rechenschritt; der Fokus bleibt. Aufgerufen aus drawExplain und, wenn das Fenster sich ändert, aus arrange.
// tipMoved: Ein rascher zweiter Tipp auf dieselbe Stelle zieht den Zug nicht
const TIP_SWAP_MS = 450;
let tipMoved = -TIP_SWAP_MS;
function seatTip() {
  const explain = $('explainCard'), moves = $('movesCard'), button = $('tipButton');
  seatExplain();
  const up = explain.classList.contains('leads') && getComputedStyle(document.querySelector('.chess-layout')).getPropertyValue('--tip-up').trim() === '1';
  const home = up && help() === 'tip' && !moves.hidden ? explain : moves;      // ist die Rangliste weg, bleibt er mit ihr versteckt
  if ((explain.nextElementSibling === moves) === up && button.parentNode === home) return;
  const held = document.activeElement === button;
  if ((explain.nextElementSibling === moves) !== up) { if (up) moves.before(explain); else moves.after(explain); }
  if (button.parentNode !== home) {
    if (home === explain) explain.querySelector('.card-head').after(button); else $('bestMoves').before(button);
    tipMoved = performance.now();
  }
  if (held) button.focus({ preventScroll: true });
}

// „Angriff und Deckung zeigen“: Neben dem Brett steht die Tafel „Erklärung“ oben, solange der Haken an ist (hover.css --relations-first), gleich
// unter dem Knopf zur Eröffnung (seatOpening). Dort sieht man den Text zur Figur ohne Rollen, auch wenn „Dein letzter Zug“ und „Beste Züge“
// dastehen. Teilen sich Einstellungen und Tafeln eine Spalte (--relations-first: 2), steht sie gleich unter den Spielerzeilen, am grossen
// Handy quer davor (3). Umgehängt wie der Tipp-Knopf: nur wenn sich der Ort ändert. So gehen auch Tabulatortaste und Vorleser in der
// Reihenfolge, die man sieht
function seatExplain() {
  const explain = $('explainCard'), players = $('playersCard'), now = $('movesCard').parentNode, lead = [...now.children].filter((one) => one !== fieldSeat.slot);
  const want = relating() ? Number(getComputedStyle(document.querySelector('.chess-layout')).getPropertyValue('--relations-first')) || 0 : 0;
  const seat = explain.nextElementSibling === players ? 3 : explain.previousElementSibling === players ? 2 : lead[0] === explain ? 1 : 0;
  if (seat === want) return;
  const held = explain.contains(document.activeElement) ? document.activeElement : null;
  if (want === 3) players.before(explain); else if (want === 2) players.after(explain); else if (want === 1) lead[0].before(explain); else $('movesCard').after(explain);
  if (held) held.focus({ preventScroll: true });
  hoverPanel.fill();
}

// Breites Fenster (chessie.css --wide): Spielerzeilen, Balken und Eingabe stehen an der Seite, das Brett bekommt ihre Höhe
function arrange() {
  const layout = document.querySelector('.chess-layout'), wide = getComputedStyle(layout).getPropertyValue('--wide').trim() === '1', card = $('playersCard');
  seatTip();
  if (wide !== card.hidden) return;
  const held = document.activeElement === $('typeInput'), lines = [$('bottomPlayer'), $('evalBar'), $('typeForm')];
  card.hidden = !wide;
  if (wide) card.append($('topPlayer'), ...lines);
  else { document.querySelector('.board-row').before($('topPlayer')); document.querySelector('.under-board').append(...lines); }
  if (held) $('typeInput').focus({ preventScroll: true });
}

// ---------- Vollbild ----------
// Hinweis nach dem Einschalten des Vollbilds mit Maus, die ersten drei Male: Er steht unter den Tafeln neben dem Brett (oder unter der
// Erklärung, wenn sie an deren Stelle steht), nie auf dem Brett, und verschiebt es nicht
let hintTimer = 0;
function fullHint(full) {
  const hint = $('fullHint');
  clearTimeout(hintTimer);
  hint.hidden = true;
  if (!full) return;
  let store = null;
  try { store = localStorage; } catch { /* ohne Speicher */ }
  if (!hintDue(window, store)) return;
  const slot = document.querySelector('.chess-layout:is(.is-why, .is-end) .explain-slot') || document.querySelector('.side-now');
  slot.append(hint);
  hint.textContent = t('Vollbild. Die Knöpfe kommen, wenn du mit der Maus ganz nach oben fährst. Zurück mit Esc.');
  hint.hidden = false;
  hintTimer = setTimeout(() => { hint.hidden = true; }, 8000);
}

// ---------- Tanz auf Knopfdruck ----------
// Die Figuren tanzen rund zehn Sekunden im Takt (dance.js, board.dance): mit Ton zu Musik (sound.js music), ohne Ton stumm.
// Stellung, Zugrecht und gespeicherte Partie bleiben unberührt. Getanzt wird nicht, solange etwas anderes dran ist: Die
// Erklärtafel wartet auf eine Antwort, Chessie zieht, ein Fenster ist offen. Nochmals drücken, ein Klick aufs Brett oder
// ein Zug beendet den Tanz sofort (stopCelebrating im Brett). Stimme und Musik laufen nie zusammen: Der Tanz bringt die
// Stimme zum Schweigen, und sobald sie wieder spricht, hört er auf. Ohne Bewegung gibt es den Knopf nicht (chessie.css).
let dancing = null;           // lädt oder läuft gerade: { tune }
const danceBusy = () => (!board.pieces.size ? t('Hier steht noch keine Figur, die tanzen könnte.')
  : board.party?.onFree ? t('Die Figuren feiern gerade schon.')                 // gleich kommt das Fenster mit dem Ergebnis
  : coachShow.active || whyShow.active || waiting ? t('Zuerst geht es bei der Erklärung weiter.')
  : !$('noticeResult').hidden || !$('promotion').hidden || $('welcome').open || $('looks').open ? t('Schliess zuerst das Fenster.')
  : !learning() && !friend() && (computerTurn() || (state.mode === 'play' && board.running)) ? t('Chessie ist am Zug. Danach wird getanzt.') : '');
function endDance(run) {
  if (dancing !== run) return;
  dancing = null;
  run.tune?.stop();
  $('danceButton').setAttribute('aria-pressed', 'false');
}
async function toggleDance() {
  soundAt = performance.now();                                             // kein Klick über der Musik
  if (dancing) { const run = dancing; board.stopDancing(); endDance(run); return; }
  const busy = danceBusy();
  if (busy || !state.motion) { sfx('illegal'); if (busy) toast(busy); return; }
  const run = dancing = { tune: null };
  $('danceButton').setAttribute('aria-pressed', 'true');
  field.stop();
  hush();
  hideEvent($('noticeEvent'));
  const tune = run.tune = await music(TRACK.file, TRACK.gain);
  if (dancing !== run) { tune?.stop(); return; }                           // inzwischen wieder gedrückt
  if (danceBusy()) { endDance(run); return; }
  // Uhr des Tanzes: was man gerade hört. Ohne Ton, oder wenn er mittendrin ausgeht, läuft sie nach der Uhr der Seite weiter
  const begun = performance.now() + 150;
  let ahead = 0;
  const clock = () => { const now = (performance.now() - begun) / 1000, heard = tune?.time(); if (heard == null) return now + ahead; ahead = heard - now; return heard; };
  const cast = dancePlan([...board.pieces].map(([square, piece]) => ({ square, ...piece })), { seed: Math.floor(Math.random() * 2 ** 31), flipped: board.flipped });
  showBoard();                                                             // am Handy kam der Knopf aus dem Menü ganz oben
  // Schluss auch, sobald die Stimme spricht, ein Fenster aufgeht oder die Erklärtafel kommt
  if (!board.dance(cast, TRACK, clock, { still: () => !speaking() && !danceBusy(), onEnd: () => endDance(run) })) endDance(run);
}

// Bewegung an/aus (board.js calm, chessie.css [data-motion])
function setMotion(on) {
  state.motion = on;
  document.documentElement.dataset.motion = on ? 'on' : 'off';
  $('motionSelect').value = on ? 'on' : 'off';
}

// ---------- Bedienung ----------
async function copy(text, message) {
  try { await navigator.clipboard.writeText(text); toast(message); } catch { toast(t('Kopieren ist in diesem Browser nicht erlaubt.')); }
}

function setUp() {
  LEVELS.forEach((level, i) => $('levelSelect').append(new Option(level.name, String(i))));
  $('levelSelect').onchange = (e) => { state.level = Number(e.target.value); save(); draw(); };
  $('colorSelect').onchange = (e) => { leaveQuest(); state.color = e.target.value; state.flipped = false; quiet(); refresh(); };
  $('helpSelect').onchange = (e) => { const was = help(); state.help[state.mode] = e.target.value; tipStage = 0; advised = ''; save(); quiet(); if (was === 'off') { refresh(); return; } draw(); if (help() === 'always' && !thinking && !computerTurn()) advise(); };
  // mitten in einer Erklärung ausgeschaltet: gleich weiterspielen
  $('coachToggle').onchange = (e) => { state.coach = e.target.checked; save(); if (!state.coach && waiting) waiting(); };
  $('relationsToggle').onchange = (e) => setRelations(e.target.checked);
  $('motionSelect').onchange = (e) => { setMotion(e.target.value === 'on'); save(); };
  $('countSelect').onchange = (e) => { state.count = Number(e.target.value); focusRank = 0; save(); draw(); };
  $('tipButton').onclick = ({ detail }) => {
    // dritte Stufe: den gezeigten Zug ziehen, wie ein Doppelklick in der Rangliste
    if (tipStage >= 2) {
      if (detail && performance.now() - tipMoved < TIP_SWAP_MS) return;      // eben erst unter den Finger gekommen (seatTip); Tasten gelten sofort
      const lines = linesNow(), line = lines[Math.min(focusRank, lines.length - 1)];
      if (line && !computerTurn() && !waitingOnline()) { soundAt = performance.now(); choose(line.pv[0]); }
      return;
    }
    sound('tip');
    jot((game) => { game.tips++; });
    tipStage++;
    board.selected = null;
    draw();
    showBoard();
    quiet();
    variety.begin();
    if (tipStage === 1) tell([...threatPhrases(), ...tipPhrases()], 0.35);      // die Gefahr zuerst: Wer nur den Anfang hört, zieht sonst daran vorbei
    else tellBest(0.35);
  };
  $('offerShow').onclick = startQuest;
  $('offerNo').onclick = () => { declineOffer(); draw(); };
  document.querySelectorAll('button[data-mode]').forEach((b) => { b.onclick = () => { if (state.mode !== b.dataset.mode) { leaveQuest(); state.mode = b.dataset.mode; board.stopCelebrating(); quiet(); hideEvent($('noticeEvent')); if (friend() && online.last && adoptRoom(online.last)) return; refresh(); } }; });
  // war die Partie zu Ende, steht danach wieder das Schlussfenster da
  $('lessonReturn').onclick = () => { state.mode = 'play'; quiet(); refresh(); backToEnd(); };
  new MutationObserver(shine).observe($('noticeResult'), { attributes: true, attributeFilter: ['hidden'] });
  // eine Erklärung beginnt oder endet (is-why): Das Feld zur Eröffnung geht zu (seatOpening)
  new MutationObserver(shine).observe(document.querySelector('.chess-layout'), { attributes: true, attributeFilter: ['class'] });
  $('newButton').onclick = () => {
    leaveQuest();
    fanfare();
    // gegen ein Gegenüber: neue Partie heisst neuer Raum mit neuem Link
    if (friend()) { startRoom(); toast(t('Neue Partie mit neuem Link. Schick die Einladung los.')); return; }
    const before = snapshot();
    newGame();
    offerBack(t('Neue Partie.'), before);
  };
  $('resumeButton').onclick = () => {
    fanfare();
    const before = snapshot();
    cutHere();
    quiet();
    rebuild();
    refresh();
    offerBack(t('Es geht ab hier weiter.'), before);
  };
  $('undoButton').onclick = () => { sound('undo'); step(-1); };
  // Alles zurücksetzen (unter den Lektionen), erst nach Rückfrage. Gelöscht wird nur, was Chessie speichert (chessie-…),
  // nicht Hell/Dunkel und Zoom: Die teilen alle Web-Apps auf dieser Seite. Danach von vorn wie beim ersten Besuch.
  // Die Sprache bleibt: Wer auf Englisch zurücksetzt, will danach nicht vor einer deutschen Seite stehen.
  const askReset = (open) => { $('resetAsk').hidden = !open; $('resetButton').hidden = open; drawHeft(); $(open ? 'resetNo' : 'resetButton').focus(); };
  $('heftCopy').onclick = () => copy(report(book.games, { done: LESSONS.filter((_, index) => learn.done(index)).length }), t('Kopiert. Füg den Text im Gespräch mit Claude ein.'));
  $('resetButton').onclick = () => askReset(true);
  $('resetNo').onclick = () => askReset(false);
  $('resetYes').onclick = () => {
    hush();
    try { for (const key of Object.keys(localStorage)) if (key.startsWith('chessie-') && key !== LANG_STORE) localStorage.removeItem(key); } catch { /* ohne Speicher: nichts zu löschen */ }
    history.replaceState(null, '', location.pathname + location.search);
    location.reload();
  };
  $('redoButton').onclick = () => { sound('undo'); step(1); };
  // Gegner: Stockfish oder ein Mensch über einen Link (die Auswahl gibt es nur, wenn der Spielraum erreichbar ist)
  $('opponentSelect').onchange = (e) => {
    leaveQuest();
    fanfare();
    if (e.target.value === 'friend') { startRoom(); toast(t('Neue Partie gegen ein Gegenüber. Schick die Einladung los.')); } else { leaveRoom(); newGame(); }
  };
  // Einladung: am Handy über „Teilen“, sonst in die Zwischenablage
  $('friendLink').onclick = async () => {
    const url = linkOf(online.room.code);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Chessie', text: t('Spiel eine Partie Schach gegen mich:'), url }); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    copy(url, t('Einladungslink kopiert. Schick ihn zum Beispiel per WhatsApp.'));
  };
  // Aufgeben erst beim zweiten Klick
  let asking = 0;
  $('friendResign').onclick = () => {
    const button = $('friendResign'), reset = () => { clearTimeout(asking); button.classList.remove('asking'); button.textContent = t('Aufgeben'); };
    if (!button.classList.contains('asking')) { button.classList.add('asking'); button.textContent = t('Wirklich aufgeben?'); asking = setTimeout(reset, 4000); return; }
    reset();
    if (!online.resign()) toast(t('Keine Verbindung. Versuch es gleich nochmals.'));
  };
  $('flipButton').onclick = () => { sound('flip'); state.flipped = !state.flipped; save(); draw(); };
  $('danceButton').onclick = toggleDance;
  $('danceButton').addEventListener('pointerdown', () => { if (!dancing && state.motion) readyMusic(TRACK.file).catch(() => {}); });
  $('shareButton').onclick = () => copy(`${location.origin === 'null' ? '' : location.origin}${location.pathname}#${encodeGame(state)}`, t('Link kopiert.'));
  $('copyFen').onclick = () => copy(chess.fen(), t('FEN kopiert.'));
  $('copyPgn').onclick = () => copy(replay(state).pgn(), t('PGN kopiert.'));
  $('loadButton').onclick = () => {
    const game = readPosition($('positionInput').value);
    if (!game) { sound('illegal'); toast(t('Das ist keine gültige FEN oder PGN.')); return; }
    leaveQuest();
    const before = snapshot();
    state.mode = 'analyse';
    newGame(game.startFen, game.moves);
    $('positionInput').value = '';
    offerBack(t('Geladen.'), before);
    showBoard();            // Handy: Das Feld zum Laden steht weit unter dem Brett
  };
  $('moveList').onclick = (e) => { const b = e.target.closest('button'); if (b && !quest) { sound('undo'); goTo(Number(b.dataset.ply)); } };
  const rankOf = (e) => { const b = e.target.closest?.('button[data-rank]'); return b ? Number(b.dataset.rank) : null; };
  // der zweite Klick eines Doppelklicks spielt den Zug (ein dblclick kommt nicht an, weil der erste die Liste neu zeichnet)
  $('bestMoves').onclick = (e) => { const rank = rankOf(e); if (rank === null || !linesNow()[rank]) return; if (e.detail > 1 && !computerTurn() && !waitingOnline()) { soundAt = performance.now(); choose(linesNow()[rank].pv[0]); } else { focusRank = rank; board.selected = null; draw(); quiet(); if (rank) { variety.begin(); tell(movePhrases(rank)); } else tellBest(); } };
  $('bestMoves').onmouseover = (e) => { hoverRank = rankOf(e); drawArrows(); };
  $('bestMoves').onmouseleave = () => { hoverRank = null; drawArrows(); };
  new ResizeObserver(toCurrentMove).observe($('moveList'));
  $('typeInput').oninput = () => { $('typeError').textContent = ''; };
  // ein Klick anderswohin: Die Meldung hat sich erledigt
  document.addEventListener('click', ({ target }) => { if (!target.closest('#typeForm')) $('typeError').textContent = ''; });
  $('typeForm').onsubmit = (e) => {
    e.preventDefault();
    soundAt = performance.now();
    if (learning()) {
      $('typeError').textContent = learn.typed($('typeInput').value);
      if ($('typeError').textContent) sfx('illegal'); else $('typeInput').value = '';
      return;
    }
    if (waiting && coachShow.active) { $('typeError').textContent = CHOOSE_FIRST; coachShow.nudge(); return; }
    const text = $('typeInput').value, move = computerTurn() || waitingOnline() ? null : findTypedMove($('typeInput').value, chess.moves({ verbose: true })) || findSaidMove($('typeInput').value, chess.moves({ verbose: true }));
    $('typeError').textContent = move ? '' : computerTurn() ? (friend() ? t('Dein Gegenüber ist am Zug.') : t('Chessie ist am Zug.')) : waitingOnline() ? onlineRefusal() : looksLikeMove($('typeInput').value) ? t('Diesen Zug gibt es hier nicht.') : TYPE_HELP;
    if (move) { $('typeInput').value = ''; if (asksPromotion(move, text)) tryMove(move.from, move.to); else choose(uciOf(move)); } else sfx('illegal');
  };
  // ein Link in den offenen Tab eingefügt: neu laden, restore() liest ihn
  window.addEventListener('hashchange', () => { if (/^#(z=|fen=|lernen|partie-)/.test(location.hash)) location.reload(); });
  document.addEventListener('keydown', (e) => {
    // ist ein Fenster offen, gehören ihm die Tasten: sonst blätterten die Pfeile in der Partie dahinter
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || (ownsKeys(e.target) && !(e.key === 'Escape' && e.target.id === 'typeInput'))) return;
    if (e.key === 'Escape' && !$('promotion').hidden) { closePromotion(); if (typedPromotion) $('typeInput').focus(); e.preventDefault(); return; }
    // vertippt: Esc leert das Eingabefeld, dann wirken dort auch die Tasten wieder
    if (e.key === 'Escape' && e.target.id === 'typeInput' && e.target.value) { e.target.value = ''; $('typeError').textContent = ''; e.preventDefault(); return; }
    if (e.key === 'Escape' && field.open) { fieldSeat.close(true); e.preventDefault(); return; }
    // eine Erklärung läuft: Pfeiltasten blättern ihre Schritte, Esc beendet sie
    if (e.key === 'Escape' && !$('noticeResult').hidden) { hideResult($('noticeResult')); e.preventDefault(); return; }
    const show = coachShow.active ? coachShow : whyShow.active ? whyShow : null;
    if (show && ['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key) && $('promotion').hidden) {
      if (e.key === 'Escape') show.escape();
      else if (show.why.steps.length > 1) show.go(e.key === 'ArrowLeft' ? -1 : 1);
      e.preventDefault();
      return;
    }
    if (learning()) {
      // Pfeiltasten blättern durch die Lektion; über eine offene Aufgabe geht es nur mit „Überspringen“
      if (e.key === 'ArrowLeft') learn.back();
      else if (e.key === 'ArrowRight' && ['show', 'solved'].includes(learn.status)) learn.next();
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else return;
    sound('undo');
    e.preventDefault();
  });
  for (const id of ['newButton', 'danceButton']) $(id).setAttribute('aria-keyshortcuts', HINTS[id].toLowerCase());
  $('keysTop').innerHTML = KEYS.filter(({ top }) => top).map(keyRow).join('');
  $('keysList').innerHTML = KEYS.filter(({ top, full, voice }) => !top && (!full || canFull(document)) && (!voice || VOICES.length)).map(keyRow).join('');
  $('keysButton').onclick = () => $('keys').showModal();
  $('keysClose').onclick = () => $('keys').close();
  // ein Klick daneben schliesst: Der dunkle Grund gehört zum Fenster, liegt aber ausserhalb seines Rahmens
  $('keys').onclick = ({ target, clientX: x, clientY: y }) => { const box = $('keys').getBoundingClientRect(); if (target === $('keys') && (x < box.left || x > box.right || y < box.top || y > box.bottom)) $('keys').close(); };
  // die Taste am Knopf: erst nachsehen, wenn die Maus darauf zeigt oder man mit Tab darauf kommt, denn 1, 2, 3 wechseln mit der Tafel.
  // Setzt die App den Fokus selbst (goldener Knopf im Schlussfenster), bleibt sie weg: Sie läge sonst dauernd über dem Text
  let tabAt = -1000;
  const hint = ({ type, target }) => {
    const button = target.closest?.('button'), key = button && keyHint(button), tab = type === 'focusin' && performance.now() - tabAt < 400;
    if (!button || (type === 'focusin' && !tab)) return;
    if (key) button.dataset.key = key; else delete button.dataset.key;
    if (tab) button.dataset.keyTab = '';
  };
  document.addEventListener('keydown', ({ key }) => { if (key === 'Tab') tabAt = performance.now(); }, true);
  document.addEventListener('pointerover', hint);
  document.addEventListener('focusin', hint);
  document.addEventListener('focusout', ({ target }) => { if (target.dataset) delete target.dataset.keyTab; });
  $('keys').onkeydown = (e) => { if (e.key === '?') { $('keys').close(); e.stopPropagation(); e.preventDefault(); } };   // sonst stünde das „?“ danach im Eingabefeld
  initKeys(keyDeeds, () => ($('welcome').open || $('keys').open || $('looks').open ? '' : $('promotion').hidden ? undefined : 'pick'));
  initHeader();
  floatMenu();
  initZoom($('zoomControl'));
  // Deutsch | Englisch lädt die Seite neu. Partie samt Zeiger für ↶/↷, Lektion samt Schritt und der Raum einer Partie gegen ein Gegenüber
  // sind gespeichert (save, learn.save, keepRoom): Man macht an derselben Stelle weiter. Ohne Speicher reist die Lektion oder die Partie in der Adresse mit
  initLangSwitch($('langControl'), { beforeReload: () => save(), link: () => (learning() ? `lernen-${learn.lesson + 1}` : state.moves.length || state.startFen !== START_FEN ? encodeGame(state) : '') });
  arrange();
  new ResizeObserver(arrange).observe(document.querySelector('.chess-layout'));
  // nach dem Neuladen wie beim ersten Öffnen: Die alte Rollposition gälte für eine Seite, die noch wächst (Handy quer: 52 Punkte zu weit)
  history.scrollRestoration = 'manual';
  const framed = () => requestAnimationFrame(() => requestAnimationFrame(frameBoard));
  window.addEventListener('load', () => { if (!window.scrollY) framed(); });
  matchMedia('(orientation: portrait)').addEventListener('change', framed);
  window.addEventListener('resize', () => { if (offer) drawOffer(); });
  // Vollbild mit Maus: Die Seite steht fest (fullscreen.js initFixed). Dann gibt es nichts einzurahmen, und beim Verlassen steht die Seite
  // wieder, wo sie vorher war
  const fixed = initFixed(document.querySelector('.chess-layout'));
  initFull({ button: $('fullButton'), bar: document.querySelector('.topbar'), onChange: (full) => { const was = fixed.on; if (!fixed.sync() && !was) framed(); fullHint(full); } });
  initTheme($('themeButton'));
  initSound($('soundButton'));
  // der Knopf zur Eröffnung leuchtet still: Gleichzeitig sagt die Stimme ihren Namen
  onGlow((spot) => { if (spot !== 'opening') glowSound(() => glowing() === spot); });
  // Aussehen von Brett und Figuren: gilt nach dem Neuladen, die Partie bleibt gespeichert
  initLooks($('lookButton'), $('looks'), (board, pieces) => { save(); keepLook(board, pieces); });
  const repeatable = () => { $('lessonSay').disabled = !isOn(); $('gameSay').disabled = !isOn() || !anythingSaid(); };
  onTalk(repeatable);
  $('gameSay').onclick = again;
  initVoice($('voiceTop'), [$('lessonVoice'), $('gameVoice')], () => { repeatable(); field.voiceChanged(); }, noVoice).then((any) => { $('lessonSay').hidden = $('gameSay').hidden = $('welcomeListen').hidden = !any; field.paint(); });
  // übrige Knöpfe und Auswahllisten: ein leiser Klick, wenn die Bedienung keinen eigenen Klang hatte
  const plain = (e) => { if (e.target.closest?.('button, select, summary') && !e.target.closest('#soundButton, #boardPixel, #board') && performance.now() - soundAt > 60) sfx('click'); };
  document.addEventListener('click', (e) => { if (!e.target.closest?.('select')) plain(e); });
  document.addEventListener('change', plain);
}

// Erster Besuch: Begrüssung über Lektion 1. Browser spielen Ton meist erst nach einem Klick ab: Wo es schon geht, liest die
// Stimme das Fenster gleich vor, sonst über den Knopf „Vorlesen“. Lektion 1 folgt erst nach der Antwort, nach dem „Hallo“
// der Stimme. Esc heisst: in den Lektionen bleiben
function welcome() {
  let seen = false;
  try { seen = localStorage.getItem(WELCOME) === '1'; } catch { /* ohne Speicher: bei jedem ersten Besuch */ }
  const dialog = $('welcome'), read = () => { if (dialog.open) say(SAYINGS.welcome, 0.3); };
  if (seen || typeof dialog.showModal !== 'function') return;
  hush();
  const answer = (play) => {
    try { localStorage.setItem(WELCOME, '1'); } catch { /* dann eben nochmals beim nächsten ersten Besuch */ }
    dialog.close();
    if (play) document.querySelector('button[data-mode="play"]').click();
    greet();
    if (!play && learning()) learn.speak(true);
  };
  $('welcomeLearn').onclick = () => answer(false);
  $('welcomePlay').onclick = () => answer(true);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); answer(false); });
  [, $('welcomeText').textContent, $('welcomeAsk').textContent] = SAYINGS.welcome;
  $('welcomeListen').onclick = read;
  dialog.showModal();
  soundAllowed().then((yes) => { if (yes) read(); });
}

// Solange die Begrüssung offen ist, läge der Hinweis dahinter
function noVoice() {
  if ($('welcome').open) $('welcome').addEventListener('close', noVoice, { once: true }); else toast(t('Die Stimme lässt sich gerade nicht laden.'));
}

restore();
setMotion(state.motion);
setUp();
// Partie gegen ein Gegenüber: über einen Einladungslink beitreten, sonst eine laufende weiterführen
if (invited) { if (SERVER) joinRoom(invited); else toast(t('Partien gegen ein Gegenüber gibt es hier noch nicht.')); } else if (SERVER && savedRoom()) online.open(savedRoom());
engine.onRecover = () => { if (!learning()) refresh(); };
engine.onSlow = () => { if (started && !learning()) draw(); };
rebuild();
if (foreign) respell();
refresh();
started = true;
if (replaced?.moves.length) offerBack(badLink || t('Partie aus dem Link geladen.'), replaced); else if (badLink) toast(badLink, { duration: 8000 });
if (fresh) welcome();
// Schnee gehört zum Brett „Schnee“ (look.js): Flocken auf dem Brett; die Datei wird nur dann überhaupt geladen
if (SNOW) import('./snow.js');
