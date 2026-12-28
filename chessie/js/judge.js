// Bewertungen in Worte fassen, Züge einstufen, deutsche Schreibweise, Spielstufen. Reine Funktionen ohne Browser.
import { isEnglish, t, tr, T } from './lang.js';
import { tidyMove, wordedMove, namesNewPiece } from './english-moves.js';

// ---------- Schreibweise ----------
// (auf Englisch haben Figuren kein Geschlecht und keinen Fall: Die Formen unterscheiden sich nur in Artikel und Besitzer)
const inEnglish = (word, letter) => ({ name: word[0].toUpperCase() + word.slice(1), den: `the ${word}`, der: `The ${word}`, dein: `your ${word}`, letter });
export const PIECE = isEnglish() ? { p: inEnglish('pawn', ''), n: inEnglish('knight', 'N'), b: inEnglish('bishop', 'B'), r: inEnglish('rook', 'R'), q: inEnglish('queen', 'Q'), k: inEnglish('king', 'K') } : {
  p: { name: 'Bauer', den: 'den Bauern', der: 'Der Bauer', dein: 'dein Bauer', letter: '' },
  n: { name: 'Springer', den: 'den Springer', der: 'Der Springer', dein: 'dein Springer', letter: 'S' },
  b: { name: 'Läufer', den: 'den Läufer', der: 'Der Läufer', dein: 'dein Läufer', letter: 'L' },
  r: { name: 'Turm', den: 'den Turm', der: 'Der Turm', dein: 'dein Turm', letter: 'T' },
  q: { name: 'Dame', den: 'die Dame', der: 'Die Dame', dein: 'deine Dame', letter: 'D' },
  k: { name: 'König', den: 'den König', der: 'Der König', dein: 'dein König', letter: 'K' },
};
// mit Besitzer: whose 'dein' | 'gegner'; akk: wen?  „dein Läufer“, „deinen Läufer“, „der gegnerische Läufer“, „die gegnerische Dame“
export function pieceOf(type, whose, akk = false) {
  if (isEnglish()) return `${whose === 'dein' ? 'your' : "the opponent's"} ${PIECE[type].den.slice(4)}`;
  if (type === 'q') return whose === 'dein' ? 'deine Dame' : 'die gegnerische Dame';
  const name = akk ? PIECE[type].den.slice(4) : PIECE[type].name;
  if (whose === 'dein') return `dein${akk ? 'en' : ''} ${name}`;
  return `${akk ? 'den gegnerischen' : 'der gegnerische'} ${name}`;
}
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const SIDE = T({ w: 'Weiss', b: 'Schwarz' });

const EN_DE = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
// Nf3 → Sf3, exd8=Q+ → exd8=D+, O-O → 0-0; auf Englisch bleibt die Zugschrift, wie sie ist
export const germanSan = (san) => (isEnglish() ? san : san.replace(/O/g, '0').replace(/[KQRBN]/g, (c) => EN_DE[c]));

// getippter Zug (deutsch) gegen die erlaubten Züge (chess.js verbose); Gross-/Kleinschreibung der Figur,
// x, +, #, = und 0/O sind egal. Mehrdeutig oder unbekannt → null
// auch in Wörtern: „Springer f3“, „Dame schlägt h5“, „Bauer e4“, „kurze Rochade“, „Rochade lang“, „kurz rochieren“
// Englische Worte liest english-moves.js; hier nur, was die Schreibweise umgibt
const IN_WORDS = isEnglish() ? [[/^.*\bcastl(e|es|ing|ed)\b.*$/i, '0-0'], [/(^|\s)(to|on|from)(?=\s)/gi, ' ']] : [[/\b(kurze?|kleine?)\s+roch(ade|ieren?)|\broch(ade|ieren?)[\s,]+(kurz|klein)(?![a-z])|^\s*roch(ade|ieren?)\s*$/i, '0-0'], [/\b(lange?|grosse?|große?)\s+roch(ade|ieren?)|\broch(ade|ieren?)[\s,]+(lang|gross|groß)(?![a-zß])/i, '0-0-0'], [/\bbauer\b/gi, ''], [/\bspringer\b/gi, 'S'], [/\bläufer\b/gi, 'L'], [/\bturm\b/gi, 'T'], [/\bdame\b/gi, 'D'], [/\bkönig\b/gi, 'K'], [/(^|\s)(schlägt|nimmt|nach|auf|von)(?=\s)/gi, ' ']];
// „D-Bauer“ ist der Bauer auf der d-Linie; was geschlagen wird („Bauer schlägt Läufer auf c4“), braucht es nicht, und „e. p.“ auch nicht
export const simpler = (text) => text.replace(/^\s*([a-h])\s*-?\s*(?=bauer\b)/i, (_, file) => `${file.toLowerCase()}-`)
  .replace(/((?:schlägt|nimmt)\s+)(?:de[nr]\s+|die\s+|das\s+)?(?:bauern?|springer|läufer|turm|dame)\s+(?=(?:(?:auf|in)\s+)?[a-h][1-8])/i, '$1').replace(/\s*(?:\be\.?\s?p\.?|,?\s*en passant\.?)\s*$/i, '');
// Wer „Bauer“ schreibt, meint einen Bauern, wer „schlägt“ schreibt, will schlagen, und nennt er die geschlagene Figur, muss sie dort stehen
const PREY = { bauer: 'p', bauern: 'p', springer: 'n', läufer: 'b', turm: 'r', dame: 'q' };
export const meant = (text, moves) => {
  const pawn = /^\s*(?:[a-h]\s*-?\s*)?bauer\b/i.test(text), takes = /(^|\s)(schlägt|nimmt)\s/i.test(text);
  const prey = PREY[text.match(/(?:schlägt|nimmt)\s+(?:de[nr]\s+|die\s+|das\s+)?(bauern?|springer|läufer|turm|dame)\s+(?:(?:auf|in)\s+)?[a-h][1-8]/i)?.[1].toLowerCase()];
  return moves.filter((m) => (m.piece === 'p' || !pawn) && (m.captured || !takes) && (!prey || m.captured === prey));
};
export const inLetters = (text) => IN_WORDS.reduce((words, [from, to]) => words.replace(from, to), text);
// Sieht das wie ein Zug aus? Sonst sagt das Eingabefeld, wie man einen schreibt
export const looksLikeMove = (text) => /[a-h][1-8]/i.test(text) || /^\s*[0oO](-?[0oO]){1,2}\s*$/.test(inLetters(text));

// (auf Englisch nennt die Umwandlung ihren englischen Buchstaben)
const GERMAN = isEnglish() ? {} : { q: 'd', r: 't', b: 'l', n: 's' };
export function findTypedMove(text, all) {
  // Englische Worte haben ihren eigenen Leser: Dort wäre „pawn takes knight on c6“ sonst ein Zug des Springers
  if (isEnglish()) { text = tidyMove(text); const said = wordedMove(text, all); if (said !== undefined) return said; }
  const clean = (s) => s.replace(/[x:+#=!?.\s-]/g, '').replace(/O/gi, '0');
  // („d-Bauer nach d4“: Die Linie steht dann doppelt)
  const short = clean(inLetters(simpler(text))), typed = /bauer/i.test(text) ? short.replace(/^([a-h])\1(?=[1-8])/, '$1') : short, moves = meant(text, all);
  if (!typed) return null;
  const exact = moves.filter((m) => clean(germanSan(m.san)) === typed || [m.promotion || '', GERMAN[m.promotion] || m.promotion || ''].some((piece) => m.from + m.to + piece === typed.toLowerCase()) || (m.promotion === 'q' && m.from + m.to === typed.toLowerCase()));
  if (exact.length === 1) return exact[0];
  // („Dc4“ und „Dame c4“ meinen die Dame: Kann sie nicht, darf nicht der d-Bauer auf c4 schlagen; „D4“ ist ein Feld. Auf Englisch
  // ebenso der Läufer: „Bc4“ ist nie der b-Bauer)
  const officer = (isEnglish() ? /^B.*[a-hA-H][1-8]$/ : /^D.*[a-hA-H][1-8]$/).test(typed), loose = moves.filter((m) => clean(germanSan(m.san)).toLowerCase() === typed.toLowerCase() && !(officer && m.piece === 'p'));
  if (loose.length === 1) return loose[0];
  // Umwandlung ohne Angabe: Dame
  const promo = moves.filter((m) => m.promotion === 'q' && !officer && clean(germanSan(m.san)).slice(0, -1).toLowerCase() === typed.toLowerCase());
  return promo.length === 1 ? promo[0] : null;
}

// Umwandlung getippt, ohne die neue Figur zu nennen („e8“, „e7e8“, „Bauer e8“)? Dann fragt dasselbe Fenster wie auf dem Brett
export const asksPromotion = (move, text) => Boolean(move?.promotion) && (isEnglish() ? !namesNewPiece(text, move) : !/[dtlsqrbn]$/i.test(text.replace(/[^a-z0-9]/gi, '')) && !/dame|turm|läufer|springer/i.test(simpler(text)));

// ---------- Bewertung ----------
// score: { cp } oder { mate }, aus Sicht der Seite am Zug. flip dreht die Sicht um.
export const flip = (score) => (score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp });
export const forWhite = (score, turn) => (turn === 'w' ? score : flip(score));
// aus Sicht einer bestimmten Farbe: Plus ist gut für sie
export const forSide = (score, turn, side) => (turn === side ? score : flip(score));

// Gewinnchance in % (Formel von Lichess); mate 0 = die Seite am Zug ist schon matt
export function winChance(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

// zum Vergleichen: Ein Matt zählt mehr als jede Figur, ein nahes mehr als ein fernes
const worth = (score) => (score.mate === undefined ? score.cp : score.mate > 0 ? 100000 - score.mate : -100000 - score.mate);

// Welche Figur bei der Umwandlung? scores: { q, r, b, n }, je eine Bewertung aus Sicht des Ziehenden ({ cp } oder
// { mate }, mate 1 = sofort matt), dazu stalemate: true, wenn der Gegner danach patt ist.
// Ergebnis { best, words }: die beste Wahl und zu jeder Figur zwei Worte. prefer: Figur, die bei Gleichstand gewinnt
export function ratePromotions(scores, prefer = 'q') {
  const types = Object.keys(scores).sort((a, b) => worth(scores[b]) - worth(scores[a]));
  const top = scores[types[0]], lost = (type) => winChance(top) - winChance(scores[type]);
  const best = scores[prefer] && lost(prefer) < 1 && (top.mate !== 1 || scores[prefer].mate === 1) ? prefer : types[0];
  const words = {};
  for (const type of types) {
    if (type === best) words[type] = scores[type].mate === 1 ? t('Matt! Beste Wahl') : t('Beste Wahl');
    else if (scores[type].mate === 1) words[type] = t('Auch matt');
    else if (scores[type].stalemate) words[type] = t('Patt!');
    else words[type] = lost(type) < 5 ? t('Auch gut') : lost(type) < 20 ? t('Schwächer') : t('Viel schwächer');
  }
  return { best, words };
}

// Rangliste, in der die Dame vor Turm, Läufer und Springer steht, wenn sie gleich gut ist: Sonst rät Chessie einem Anfänger ohne Grund zum
// Läufer. Ein nahes Matt (bis 3 Züge) und eines gegen einen selbst müssen dafür gleich weit weg sein
export function queenFirst(lines) {
  const [first] = lines, move = first?.pv[0] || '';
  if (move.length < 5 || move[4] === 'q') return lines;
  const queen = lines.find(({ pv }) => pv[0] === `${move.slice(0, 4)}q`);
  if (!queen || winChance(first) - winChance(queen) >= 1) return lines;
  if (first.mate !== queen.mate && (first.mate <= 3 || queen.mate < 0)) return lines;
  return [queen, ...lines.filter((line) => line !== queen)];
}

// Warum diese Figur? Ein, zwei Sätze für das Umwandlungs-Fenster (nur Text). scores wie bei ratePromotions, je Figur
// dazu check (gibt Schach), reply (beste Antwort des Gegners, deutsch), taken (die Antwort schlägt die neue Figur),
// forks (vom neuen Springer angegriffene Figuren: [{ type, square }], wertvollste zuerst)
const WITH = T({ q: 'der Dame', r: 'dem Turm', b: 'dem Läufer', n: 'dem Springer' });
const ONE = T({ q: 'eine Dame', r: 'ein Turm', b: 'ein Läufer', n: 'ein Springer' });
export function promotionReason(best, scores) {
  const s = scores[best], q = scores.q, types = Object.keys(scores);
  if (!s) return '';
  if (s.mate === 1) return tr`Mit ${WITH[best]} ist der Gegner sofort matt.` + (best !== 'q' && q && q.mate !== 1 ? t(' Mit einer Dame wäre er es nicht.') : '');
  if (best !== 'q' && q?.stalemate) return tr`Eine Dame würde den Gegner patt setzen: Er stünde nicht im Schach, hätte aber keinen Zug mehr, und die Partie wäre remis. Mit ${WITH[best]} geht sie weiter.`;
  if (best === 'n' && s.check && s.forks?.length) {
    const [{ type, square }] = s.forks;
    return tr`Der Springer gibt Schach und greift zugleich ${PIECE[type].den} auf ${square} an. Sobald der König ausgewichen ist, schlägst du ${type === 'q' ? 'sie' : 'ihn'}.`;
  }
  const chance = (type) => winChance(scores[type]);
  const close = (type) => Math.abs(chance(best) - chance(type)) < 5;
  if (types.length > 1 && types.every((type) => scores[type].taken && close(type))) return t('Der Gegner kann die neue Figur gleich schlagen. Darum ist es fast egal, welche du nimmst.');
  if (best !== 'q' && q && Math.abs(chance(best) - chance('q')) < 1) return tr`${ONE[best][0].toUpperCase() + ONE[best].slice(1)} ist hier genauso gut wie eine Dame. Chessie nimmt ${PIECE[best].den}, du kannst aber auch die Dame nehmen.`;
  if (best === 'q') return t('Die Dame ist die stärkste Figur: Sie zieht wie Turm und Läufer zusammen.') + (s.mate > 1 ? tr` Mit ihr setzt du in ${s.mate} Zügen matt.` : '');
  // was nach einer Dame schiefgeht: nur remis (obwohl die beste Figur gewinnt) oder sogar matt für dich
  const after = q?.mate < 0 ? t(', danach setzt er dich matt') : chance(best) > 75 && q?.mate === undefined && Math.abs(q?.cp) < 30 ? t(', danach reicht es nur noch zum Remis') : '';
  return tr`Chessie hat alle vier Figuren durchgerechnet: Mit ${WITH[best]} stehst du hier besser als mit einer Dame.` + (q?.reply ? tr` Nach einer Dame zieht der Gegner ${q.reply}${after}.` : '');
}

export function scoreText(white) {
  if (white.mate !== undefined) return white.mate === 0 ? t('matt') : `${white.mate > 0 ? '+' : '−'}M${Math.abs(white.mate)}`;
  const value = Math.abs(white.cp / 100).toFixed(1).replace('.', isEnglish() ? '.' : ',');
  if (/^0.0$/.test(value)) return value;
  return (white.cp > 0 ? '+' : '−') + value;
}

// you: deine Farbe in einer Partie gegen Chessie (Stockfish); dann heisst es „Du stehst …“ und „Chessie steht …“
export function scoreWords(white, you) {
  const name = (color) => (!you ? SIDE[color] : color === you ? t('Du') : 'Chessie');
  const stands = (color) => (isEnglish() ? `${name(color)} ${you === color ? 'are' : 'is'}` : `${name(color)} ${you === color ? 'stehst' : 'steht'}`);
  if (white.mate !== undefined) return isEnglish() && you === (white.mate > 0 ? 'w' : 'b') ? `You have mate in ${Math.abs(white.mate)}` : tr`${name(white.mate > 0 ? 'w' : 'b')} setzt matt in ${Math.abs(white.mate)}`;
  const chance = winChance(white);
  const side = chance >= 50 ? 'w' : 'b';
  const lead = Math.abs(chance - 50);
  if (lead < 5) return t('Ausgeglichen');
  if (lead < 14) return tr`${stands(side)} leicht besser`;
  if (lead < 30) return tr`${stands(side)} klar besser`;
  return tr`${stands(side)} auf Gewinn`;
}

// ---------- Einstufung des eigenen Zugs ----------
// Bis 23.12.2026 zählte nur der Abstand zum besten Zug, mit den Schwellen von Lichess. Für Anfänger war das zu streng: Bei
// jedem vierten Zug kam ein Misston, und eine übersehene geschenkte Dame hiess genauso „Patzer“ wie ein eingestelltes Matt
// (gemessen an 106 simulierten Partien, docs/konzept.md). Darum zählt jetzt auch, was der Zug wirklich angerichtet hat
export const GRADES = {
  found: { label: t('Gut gesehen'), mark: '!' },          // einen Fehler des Gegners ausgenutzt
  best: { label: t('Bester Zug'), mark: '★' },
  good: { label: t('Gut'), mark: '✓' },
  inaccuracy: { label: t('Ungenau'), mark: '?!' },        // es gab etwas Besseres; steht nur da, kein Klang, keine Stimme
  missed: { label: t('Chance verpasst'), mark: '☆' },     // einen Fehler des Gegners übersehen, selbst nichts verdorben; leer, weil der volle Stern der beste Zug ist
  mistake: { label: t('Fehler'), mark: '?' },
  blunder: { label: t('Patzer'), mark: '??' },            // Figur weg, Matt möglich oder die Partie gekippt
};
// Was das Zeichen heisst, wenn man es in der Tafel „Dein letzter Zug“ antippt; nur zu lesen, darum ohne Aufnahme
export const MEANS = T({
  found: 'Dein Gegner hat einen Fehler gemacht, und du hast ihn ausgenutzt.',
  best: 'Besser kann man hier nicht ziehen.',
  good: 'Ein guter Zug. Er macht nichts kaputt.',
  inaccuracy: 'Das ist kein Fehler. Es gab nur einen etwas besseren Zug.',
  missed: 'Hier gab es einen Zug, der dir viel mehr gebracht hätte.',
  mistake: 'Nach diesem Zug stehst du deutlich schlechter da als vorher.',
  blunder: 'Das ist der schlimmste Fehler: Du verlierst dadurch viel oder sogar die Partie.',
});
// Züge, nach denen es etwas zu erklären gibt
export const NOTABLE = ['missed', 'mistake', 'blunder'];
export const isNotable = (grade) => NOTABLE.includes(grade);
// Zu jeder Spielstufe (LEVELS) die Strenge, in Prozentpunkten Gewinnchance hinter dem besten Zug: Wer gegen „Anfänger“
// spielt, hört nur, was wirklich zählt; bei „Stark“ und „Voll“ gelten die Schwellen von Lichess
const STRICT = [
  { inaccuracy: 7, missed: 14, mistake: 13, blunder: 22 },     // Anfänger, Leicht
  { inaccuracy: 5, missed: 10, mistake: 10, blunder: 20 },     // Mittel, Geübt
  { inaccuracy: 5, missed: 10, mistake: 10, blunder: 15 },     // Stark, Voll
];
const LOST_ANYWAY = 10, HOPELESS = 3;     // Gewinnchance (%), unter der die Partie schon vorher verloren war
const GIFT = 8;                           // so viele Prozentpunkte schenkt ein Zug, der ein Fehler des Gegners war
const BIG_PRIZE = 4;                      // Turm oder Dame gewonnen (auch gegen eine kleinere Figur)
const NEAR = 2;                           // ein zugelassenes Matt in so vielen Zügen lehrt auch dann noch etwas
const LOSING = 25;                        // Gewinnchance (%), unter der man längst schlecht steht: Kleineres lehrt dann nichts mehr
const FREE = 3, LEFT = 200;               // eine Figur umsonst (Bauern); so viel (Hundertstel) ist es wert, dass sie stehen blieb
// ein verpasstes Matt in 1 oder 2 Zügen hört jeder; eines in 3 Zügen sieht ein Anfänger noch nicht, dort steht es nur da
export const mateLimit = (level) => (level < 2 ? 2 : 3);

// before: Bewertung des besten Zugs, after: nach dem gespielten Zug – beide aus Sicht des Spielers.
// earlier: seine Gewinnchance vor dem letzten Zug des Gegners (null: unbekannt); daran sieht man, ob der etwas geschenkt hat.
// lost, hit: moveCost(), won: prizeOf(), offer: offerOf() aus explain.js; level: Spielstufe
// Ergebnis: grade; loss (Prozentpunkte); mate: Matt in 1 bis 3 Zügen, das man ausgelassen hat (sonst 0); free: verpasst nur,
// weil eine Figur umsonst stehen blieb; gifted: Der Gegner hatte eben etwas geschenkt
export function gradeMove(before, after, { isBest = false, earlier = null, lost = 0, hit = 0, won = 0, offer = 0, sure = false, level = 2 } = {}) {
  // sure: Das Endspiel gegen den blossen König bleibt gewonnen (moveCost)
  const had = winChance(before), has = winChance(after), loss = sure ? 0 : Math.max(0, had - has);
  const limit = STRICT[Math.min(level >> 1, STRICT.length - 1)], gift = earlier === null || sure ? 0 : had - earlier;
  // ein Matt in 1 ist auch verpasst, wenn danach noch eines möglich bleibt; sonst zählt nur, dass es weg ist
  const mate = !isBest && before.mate > 0 && before.mate <= 3 && (before.mate === 1 || !(after.mate > 0)) ? before.mate : 0;
  // eine Figur stand frei zum Schlagen und blieb stehen: Das sagt Chessie auch, wenn man längst gewinnt, aber nicht, wenn alles
  // verloren ist (dort war sie in 10 von 31 Fällen gar nicht zu gewinnen); gegen eine schwache Stufe lohnen sich Turm und Dame auch dann
  // (Sieht Stockfish beim längeren Rechnen schon ein fernes Matt, stand die Figur trotzdem frei. Ein Matt in 1 bis 3 geht vor)
  const left = worth(before) - worth(after) >= LEFT, ignored = !isBest && !mate && (had >= HOPELESS || (level < 2 && offer >= BIG_PRIZE)) && offer >= FREE && won < 1 && left;
  // Wer dabei selbst eine Figur weggibt, ohne dass es der beste Zug ist, hat nichts ausgenutzt: Steht man auf Gewinn, sieht man das der
  // Gewinnchance nicht an (Dame für Springer kostet dort unter 2 %)
  const wasted = !isBest && won <= -FREE;
  const rate = () => {
    if ((isBest || (loss < 2 && !wasted)) && gift >= 12 && has >= earlier + 10 && !mate) return 'found';
    // Dame oder Turm gewonnen, oder eine Figur fürs Matt geopfert: Das ist ein Lob wert, auch wenn man längst gewinnt
    if (won >= BIG_PRIZE && loss < limit.inaccuracy && !mate && !(after.mate < 0)) return 'found';
    if (isBest && after.mate > 0 && after.mate <= 3 && hit >= 3) return 'found';
    if (isBest) return 'best';
    if (after.mate > 0) return loss >= limit.inaccuracy ? 'inaccuracy' : 'good';
    // in verlorener Stellung kommt das Matt ohnehin: Ob Stockfish es schon vorher sieht, ist Zufall. Dann lehrt nur noch ein Matt in 1 etwas
    if (after.mate < 0 && !(before.mate < 0) && (had >= LOSING || -after.mate <= NEAR)) return had >= LOST_ANYWAY ? 'blunder' : had >= HOPELESS && after.mate === -1 ? 'mistake' : 'inaccuracy';
    if (loss >= limit.missed && gift >= GIFT && has >= earlier - 7 && lost < 2) return 'missed';
    if (had < LOSING && hit < 3) return loss >= limit.inaccuracy ? 'inaccuracy' : 'good';
    if (loss >= limit.blunder && (lost >= 3 || loss >= 30)) return 'blunder';
    if (loss >= limit.mistake) return 'mistake';
    // die Partie ist längst entschieden: Eine glatt eingestellte Figur ist nicht „gut“, aber auch kein Misston; die Dame schon, auch
    // wenn man eine kleine Figur dafür bekommt (nicht aber für einen Turm)
    if (lost >= 6 && hit >= 8 && had >= HOPELESS) return 'mistake';
    return loss >= limit.inaccuracy || (lost >= 3 && hit >= 3) ? 'inaccuracy' : 'good';
  };
  let grade = rate();
  if (mate && !isNotable(grade)) grade = mate <= mateLimit(level) ? 'missed' : 'inaccuracy';
  const free = ignored && !isNotable(grade);
  if (free) grade = 'missed';
  // Wer gegen eine schwache Stufe hinten liegt, hat noch nicht verloren: Ein eingestellter Turm oder die Dame ist dort ein Fehler.
  // (Gemessen: Auf „Anfänger“ gingen 40 von 65 Partien nicht verloren, in denen man einmal unter 25 % lag)
  const behind = level < 2 && !isNotable(grade) && had >= HOPELESS && had < LOSING && lost >= 4 && hit >= VALUE.r;
  if (behind) grade = 'mistake';
  // offered: Der bessere Zug hätte eine Figur gewonnen (für Fehler und Patzer, deren Antwort nur einen Bauern kostet)
  return { grade, loss, mate, free, behind, offered: !isBest && offer >= FREE && left, gifted: gift >= GIFT };
}

// Unterbrechen darf Chessie nur, wenn sie auch sagen kann, warum. why: Gründe für den besseren Zug (explainMove), reason:
// Antwort des Gegners (explainMistake). Droht nichts Greifbares, war es eine verpasste Chance, wenn der bessere Zug etwas
// Greifbares gebracht hätte, und sonst nur ungenau. Hat sich die Partie gedreht, bleibt es beim Urteil
const TANGIBLE = new Set(['mate', 'forced-mate', 'fork', 'wins', 'promotion', 'pin', 'skewer']);
const TURNED = 30, HEAVY = 25, PIECE_GONE = 20, SLIGHT = 10;
export function tellable(grade, { why = [], reason = null, mate = 0, loss = 0, left = '', lost = 0, hit = 0 } = {}) {
  if (!isNotable(grade)) return grade;
  if (mate) return reason && !reason.text ? 'missed' : grade;
  if (grade !== 'missed' && (!reason || reason.text || left)) return grade;        // left: nicht zurückgeschlagen (unanswered); ohne Antwort ist die Partie zu Ende (Patt)
  const prize = why.some(({ kind }) => TANGIBLE.has(kind));
  // „Chance verpasst“ passt nicht, wenn der Zug viel kostet und man sieht, womit der Gegner ihn bestraft: Dann war es ein Fehler, auch
  // wenn der Gegner einem gerade erst etwas geschenkt hatte. Gibt es dazu einen Gewinn, den man ausliess, muss gleich eine Figur fallen
  if (grade === 'missed' && reason?.text && loss >= (reason.bare ? TURNED : hit >= 3 ? PIECE_GONE : HEAVY) && (hit >= 3 || !prize)) return hit >= 3 || loss >= TURNED ? 'blunder' : 'mistake';
  if (prize) return 'missed';
  if (grade !== 'missed' && lost >= 3) return grade;        // am Ende fehlt eine Figur: Ob Chessie sie nennen kann, weiss erst explained
  // auch eine verpasste Chance, die so viel kostet, ist nicht „ungenau“; hat sie keinen Grund, wird sie es in explained doch
  return loss >= TURNED ? grade : 'inaccuracy';
}

// Eine Figur hätte man umsonst haben können (free, offered): Bei Fehlern und Patzern sagt Chessie das nur, wenn die Antwort des Gegners
// das Wichtigste verschweigt, weil sie bloss einen Bauern kostet (auch erst ein paar Züge später), etwas angreift oder nichts Greifbares droht
export const overlooked = (grade, { free, offered, reason, main }) => Boolean((free || main?.kind === 'wins') && (grade === 'missed' ? free || offered : ['mistake', 'blunder'].includes(grade) && offered && !reason?.note && (!reason?.text || reason.pawn || reason.falls === 'p' || reason.bare)));

// Bleibt für beide Schritte nur „Danach stehst du schlechter als vorher“ und „Danach stehst du besser“, sagt Chessie lieber nichts.
// main: Hauptgrund für den besseren Zug (mainReason), reason: Antwort des Gegners, mit note, wenn sich ein Endspiel gedreht hat
// „Dann gibst du nichts her“ nennt keine Figur: Das reicht nicht zu einer verpassten Chance und auch nicht, wenn die Antwort des
// Gegners bloss angreift oder Schach gibt (bare), obwohl wenig verloren ist
// had: Gewinnchance vor dem Zug. Ist die Partie ohnehin verloren, lohnt sich kein Halt für „Dann verlierst du weniger“ (less)
export function explained(grade, { main = null, reason = null, mate = 0, loss = TURNED, lost = 0, had = 100 } = {}) {
  if (had < LOST_ANYWAY && !mate && main?.less && isNotable(grade)) return 'inaccuracy';
  // ein gewonnenes oder ausgeglichenes Endspiel verspielt (turned): Das ist nie bloss ungenau
  if (grade === 'inaccuracy' && main?.kind === 'turned' && loss >= HEAVY) return 'blunder';
  if (!isNotable(grade) || mate) return grade;
  const names = Boolean(main?.text) && !(main.kind === 'keep' && !main.square), silent = reason && !reason.text && !reason.note && loss < TURNED;
  // Die Antwort zeigt nichts, und fast nichts ist verloren: kein Halt für „Danach stehst du schlechter als vorher“
  if (silent && grade !== 'missed' && loss < SLIGHT && !TANGIBLE.has(main?.kind)) return 'inaccuracy';
  if (names && !(silent && main.kind === 'trade')) return grade;
  if (silent) return 'inaccuracy';
  if (grade === 'missed') return 'inaccuracy';
  if (reason?.bare) return loss >= TURNED || lost >= 3 ? grade : 'inaccuracy';
  return main?.text || !reason || reason.text || reason.note ? grade : 'inaccuracy';
}

// Hält Chessie nach dem Zug index an? grades: Einstufungen der Partie, offered: Der beste Zug stand schon da („Hilfen: immer“).
// Eine Figur, die umsonst stehen blieb, ist kurz nach dem letzten Halt keinen neuen wert: Sonst steht die Partie bei Anfängern
// alle paar Züge still
const RECENT = 4;                         // eigene Züge
export function stopsFor(grades, index, offered = false) {
  const made = grades[index];
  if (!made || !isNotable(made.grade) || (offered && made.grade === 'missed')) return false;
  if (!made.free && !made.behind) return true;
  for (let i = 1; i <= RECENT; i++) if (grades[index - 2 * i]?.stopped) return false;
  return true;
}

// Die wichtigsten eigenen Züge der Partie für den Rückblick, in der Reihenfolge der Partie: zuerst zählt, was am meisten
// gekostet hat (ein verpasstes Matt wiegt schwer, auch wenn man weiter gewinnt); bleibt Platz, kommen entdeckte Fehler des
// Gegners dazu, der grösste Gewinn zuerst. own(index): eigener Zug?
export function keyMoments(grades, total, own, count = 3) {
  const all = Object.entries(grades).map(([index, grade]) => ({ index: Number(index), ...grade })).filter(({ index }) => index < total && own(index));
  const by = (list, weight) => list.sort((a, b) => weight(b) - weight(a) || a.index - b.index);
  const bad = by(all.filter(({ grade }) => isNotable(grade)), ({ loss = 0, mate }) => loss + (mate ? 40 - 10 * mate : 0)), good = by(all.filter(({ grade }) => grade === 'found'), ({ won = 0 }) => won);
  return [...bad, ...good].slice(0, count).map(({ index }) => index).sort((a, b) => a - b);
}

// ---------- Spielstufen ----------
// Unter 1320 Elo kann Stockfish sich nicht selbst bremsen; die ersten drei Stufen wählen darum mit Absicht
// schwächere Züge: slip = Anteil ganz zufälliger Züge, spread = wie viele Prozentpunkte Gewinnchance ein Zug
// typischerweise schlechter sein darf.
export const LEVELS = [
  { name: t('Anfänger'), hint: t('macht oft grobe Fehler'), slip: 0.3, spread: 22, multipv: 12, movetime: 350 },
  { name: t('Leicht'), hint: t('macht ab und zu grobe Fehler'), slip: 0.12, spread: 12, multipv: 10, movetime: 350 },
  { name: t('Mittel'), hint: t('übersieht manches'), slip: 0.04, spread: 5, multipv: 8, movetime: 400 },
  { name: t('Geübt'), hint: t('etwa 1400 Elo'), elo: 1400, multipv: 4, movetime: 500 },
  { name: t('Stark'), hint: t('etwa 1900 Elo'), elo: 1900, multipv: 4, movetime: 600 },
  { name: t('Voll'), hint: t('Chessie ohne Bremse'), multipv: 1, movetime: 1000 },
];

// Zug der Stufe: legal = alle erlaubten Züge (uci), lines = Rangliste aus Sicht des Computers, best = Antwort von
// Stockfish. rnd liefert Zahlen 0 ≤ x < 1.
export function pickMove(level, lines, legal, best, rnd = Math.random) {
  if (!level.spread || !lines.length) return best || legal[Math.floor(rnd() * legal.length)];
  if (rnd() < level.slip) return legal[Math.floor(rnd() * legal.length)];
  const top = winChance(lines[0]);
  const weights = lines.map((line) => Math.exp(-(top - winChance(line)) / level.spread));
  let pick = rnd() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < lines.length; i++) {
    pick -= weights[i];
    if (pick < 0) return lines[i].pv[0];
  }
  return lines[0].pv[0];
}
