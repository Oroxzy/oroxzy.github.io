// Chessies Heft: was in den letzten Partien gegen Chessie geschah, nur auf diesem Gerät (localStorage, ein einziger Schlüssel).
// Daraus kommen der Satz am Schluss („das passiert dir öfter“), die kurze Erklärung beim dritten Mal und der Text für „Für Claude
// kopieren“. Nichts davon verlässt das Gerät, ausser jemand kopiert es selbst. Rein, ohne DOM; geprüft in tests-notebook.js.
import { GRADES, LEVELS, SIDE, VALUE, isNotable } from './judge.js';
import { isEnglish, t, tr, T } from './lang.js';
import { LESSONS } from './lessons.js';

export const KEY = 'chessie-heft';
export const GAMES = 20, BYTES = 40000;   // so viele Partien und so viel Platz höchstens
const RECENT = 5;                         // „in letzter Zeit“: diese Partie und die vier davor
const OWN = 12;                           // so viele eigene Züge braucht eine Partie, bis ein Lob ehrlich ist

// ---------- Thema ----------
// Wovon handelt ein Fehler? name: für den kopierten Text; lesson: die Lektion dazu (fehlt sie, gibt es am Schluss keinen Satz).
// „pawn“ (nur ein Bauer), „endgame“ und „other“ bekommen nie einen Satz: Dort wüsste Chessie keine Lektion, die sicher hilft
export const THEMES = {
  piece: { name: t('Figur verschenkt'), lesson: 'sicher' },
  free: { name: t('freie Figur nicht geschlagen'), lesson: 'werte' },
  missed: { name: t('Matt verpasst'), lesson: 'matt' },
  mated: { name: t('Matt zugelassen'), lesson: 'mattbilder' },
  fork: { name: t('Gabel'), lesson: 'gabel' },
  pin: { name: t('Fesselung'), lesson: 'fesselung' },
  skewer: { name: t('Spiess'), lesson: 'spiess' },
  pawn: { name: t('nur ein Bauer') },
  endgame: { name: t('Endspiel') },
  other: { name: t('anderes') },
};
const MATE = ['mate', 'forced-mate'], MOTIFS = ['fork', 'pin', 'skewer'];

// Aus dem, was das Urteil schon weiss, nie aus dem Text: grade, mate (verpasstes Matt), piece, free, fades (eine Figur blieb umsonst
// stehen), reason (explainMistake: kind, falls), main (mainReason: kind), left (nicht zurückgeschlagen, das zählt zu „free“), lost und
// hit (moveCost). '' für Züge ohne Fehler
export function themeOf({ grade, mate = 0, piece = false, free = false, fades = false, reason = null, main = null, left = '', lost = 0, hit = 0 }) {
  if (!isNotable(grade)) return '';
  if (mate) return 'missed';
  const { kind = '', falls = '' } = (grade !== 'missed' && reason) || {}, better = main?.kind || '';
  if (MATE.includes(kind) || (grade !== 'missed' && !falls && better === 'stops-mate')) return 'mated';
  if (piece || (free && !fades) || (left && grade !== 'missed' && !kind)) return 'free';
  if (MOTIFS.includes(kind)) return kind;
  if (kind === 'promotion' || (!falls && ['promotion', 'turned', 'stops-queen'].includes(better))) return 'endgame';
  // „nur ein Bauer“ heisst es auch, wenn unterwegs Figuren getauscht werden
  if (falls) return (falls === 'p' ? lost < 3 : lost < 2 && hit < 2) ? 'pawn' : 'piece';
  return MOTIFS.includes(better) ? better : 'other';
}

// ---------- Heft ----------
// Eine Partie: { id (Beginn in ms), level, color, device, voice, help, coach, moves (eigene Züge), end ('' | win | lose | draw), tips,
// lessons (daraus geöffnete Lektionen), depth: [Züge, Summe der Tiefen vor, nach dem Zug], wait: [Summe, längste] ms bis zum Urteil, slips }
// Ein Fehler darin: { ply, move (Nummer), theme, grade, depth: [vor, nach], ms, halt (Chessie hat angehalten), same (dieselbe Warnung
// wie eben, zählt nicht nochmals), short (nur kurz erklärt), key (Knopf), sec (bis zum Klick), heard (die Stimme durfte ausreden; fehlt
// ohne Stimme), again (Ist „Nochmals versuchen“ gelungen?) }
// Dazu told: das Thema des Satzes am Schluss; spots: die Stellen zum Wiederholen, siehe noteSpot
const whole = (n) => Number.isFinite(n) && n >= 0;
const fair = (game) => game && whole(game.id) && LEVELS[game.level] && whole(game.moves) && Array.isArray(game.slips) && Array.isArray(game.lessons)
  && [game.depth, game.wait].every((list) => Array.isArray(list) && list.every(whole)) && game.slips.every((slip) => slip && THEMES[slip.theme] && GRADES[slip.grade] && whole(slip.ply) && Array.isArray(slip.depth));
const MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const usable = (spot) => spot && [spot.ply, spot.move, spot.loss, spot.when].every(whole) && THEMES[spot.theme]?.lesson && typeof spot.fen === 'string' && MOVE.test(spot.uci) && MOVE.test(spot.better)
  && (spot.why === undefined || (Array.isArray(spot.why) && spot.why.every((words) => typeof words === 'string'))) && (spot.asked === undefined || whole(spot.asked));

export class Notebook {
  // storage: liefert localStorage; wirft der Browser (gesperrt, voll), bleibt das Heft bis zum Neuladen im Kopf
  constructor(storage = () => globalThis.localStorage) { this.storage = storage; this.games = []; this.load(); }

  // vor jeder Änderung neu gelesen: In einem zweiten Tab kann inzwischen etwas dazugekommen sein
  load() {
    let text = null;
    try { text = this.storage().getItem(KEY); } catch { return; }
    if (!text) return;
    let saved = null;
    try { saved = JSON.parse(text); } catch { /* kaputt: von vorn */ }
    this.games = saved?.v === 1 && Array.isArray(saved.games) ? saved.games.filter(fair) : [];
    for (const game of this.games) if ('spots' in game) game.spots = [game.spots].flat().filter(usable);
  }

  // id: die Partie, an der gerade geschrieben wird; mit „Zurückholen“ oder in einem zweiten Tab ist das nicht immer die neuste
  save(id) {
    this.games = this.games.slice(-GAMES);
    for (const game of this.games.slice(0, -1)) if (game.id !== id && game.spots?.length > 1) game.spots = [spotOf(game)];
    const text = () => JSON.stringify({ v: 1, games: this.games });
    while (this.games.length > 1 && text().length > BYTES) this.games.shift();
    try { this.storage().setItem(KEY, text()); } catch { /* kein Platz oder gesperrt */ }
  }

  game(id) { return this.games.find((one) => one.id === id) || null; }

  // edit(partie) ändert die Partie id; gibt es sie noch nicht, beginnt sie. head: womit gerade gespielt wird (zuletzt gilt)
  change(id, head, edit) {
    this.load();
    let game = this.game(id);
    if (!game) this.games.push(game = { id, moves: 0, end: '', tips: 0, lessons: [], depth: [0, 0, 0], wait: [0, 0], slips: [] });
    Object.assign(game, head);
    edit(game);
    this.save(id);
  }
}

// Ein eigener Zug ist beurteilt. own: so viele eigene Züge hat die Partie jetzt; over: Sie ist damit zu Ende; retried: Er war ein zweiter
// Versuch an derselben Stelle, ohne dass der bessere Zug dastand
export function noteMove(game, { ply, fen = '', move, own, theme = '', grade, depth, ms, same = false, retried = false, over = false }) {
  if (retried) { const slip = game.slips.findLast((one) => one.ply === ply && one.halt); if (slip) slip.again = theme ? 0 : 1; if (!theme) dropSpot(game, fen); }
  game.moves = own;
  // nach dem letzten Zug rechnet niemand mehr: Er zählt bei Tiefe und Zeit nicht mit
  if (!over) {
    game.end = '';
    game.depth = [game.depth[0] + 1, game.depth[1] + depth[0], game.depth[2] + depth[1]];
    game.wait = [game.wait[0] + ms, Math.max(game.wait[1], ms)];
  }
  if (theme) game.slips.push({ ply, move, theme, grade, depth, ms, ...(same && { same: 1 }) });
}

// ---------- eine Stelle je Partie ----------
// Aus jeder Partie bleibt eine Stelle, an der Chessie etwas erklärt hat, um sie Tage später nochmals anzubieten: { ply, move, theme,
// fen (vor dem Zug), uci (gespielt), better, loss (verlorene Gewinnprozente), when (ms), why (was Chessie zum besseren Zug sagte), many (er war
// nur ein Beispiel), en (why ist englisch), asked und result (angeboten, siehe recall.js) }. Solange die Partie läuft, stehen alle da,
// denn erst am Schluss ist klar, welche; mit der nächsten Partie bleibt nur die eine. Das Heft zeigt sie nirgends, ausser beim Kopieren.
// Erkannt wird eine Stelle an der Stellung: Nach dem Zurücknehmen steht beim selben Halbzug oft eine andere da
const dropSpot = (game, fen) => { if (game.spots) game.spots = game.spots.filter((spot) => spot.fen !== fen); };

// Nach einem Halt. Nur Themen mit Lektion, ein verpasstes Matt nur, wenn es ein Zug war: Mehr findet ein Anfänger nicht
export function noteSpot(game, { ply, fen, uci, betterUci, loss = 0, mate = 0, why = [], many = false, when }) {
  const { theme, move, halt, same } = game.slips.findLast((one) => one.ply === ply) || {};
  if (!halt || same || !betterUci || betterUci === uci || !THEMES[theme].lesson || (theme === 'missed' && mate !== 1)) return;
  dropSpot(game, fen);
  (game.spots ||= []).push({ ply, move, theme, fen, uci, better: betterUci, loss, when, ...(why[0]?.say?.length && { why: why[0].say, ...(isEnglish() && { en: 1 }) }), ...(many && { many: 1 }) });
}

// Die eine: aus dem Thema, das der Satz am Schluss genannt hat, sonst aus allen; dort die mit dem grössten Verlust
export function spotOf({ spots = [], told }) {
  const named = spots.filter(({ theme }) => theme === told);
  return (named.length ? named : spots).reduce((best, one) => (best && best.loss >= one.loss ? best : one), null);
}

// Wie oft kam jedes Thema vor? Dieselbe Warnung zweimal hintereinander zählt einmal, ein neuer Versuch an derselben Stelle auch
export function countThemes(games) {
  const count = {};
  for (const { slips } of games) for (const { theme } of slips.filter((one, i) => !one.same && slips.findIndex((other) => !other.same && other.ply === one.ply && other.theme === one.theme) === i)) count[theme] = (count[theme] || 0) + 1;
  return count;
}

// So viele Figuren (ohne Bauern) sind den Zügen einer Seite wirklich hergegeben worden: Der Gegner schlägt gleich danach, und mit dem, was
// der Zug selbst schlug und was man auf demselben Feld zurückholt, fehlen zwei Punkte oder mehr. moves: alle Züge der Partie (chess.js, verbose)
export const fallen = (moves, color) => moves.filter((move, i) => {
  const taken = moves[i + 1], back = moves[i + 2];
  if (move.color !== color || !taken?.captured || taken.captured === 'p') return false;
  return VALUE[taken.captured] - (VALUE[move.captured] || 0) - (back?.captured && back.to === taken.to ? VALUE[back.captured] : 0) >= 2;
}).length;
const ORDER = Object.keys(THEMES);
const teachable = (count, least) => ORDER.filter((theme) => THEMES[theme].lesson && (count[theme] || 0) >= least).sort((a, b) => count[b] - count[a] || ORDER.indexOf(a) - ORDER.indexOf(b));

// Ein Gedanke zum Schluss der Partie id: { kind: 'again', theme, times (in dieser Partie), all (in den letzten fünf) }, was öfter passiert,
// oder { kind: 'praise', theme }: Das häufigste Thema der Partien davor blieb diesmal aus. Sonst null.
// fell: fallen(). Steht man auf Verlust, hält Chessie nicht mehr an, wenn eine Figur fällt; ohne diese Zahl wäre das Lob in 57 von 85
// gewonnenen Testpartien falsch gewesen. Ohne Erklärungen sagt das Ausbleiben nichts, und nach einem Matt lobt niemand vermiedene Matts
// kept(ply): Steht an dieser Stelle auch am Ende noch ein Fehler? Sonst wurde der Zug zurückgenommen (undone: Das steht dann im Satz,
// denn die Zahlen im Schlussfenster zählen nur, was am Ende dasteht)
export function closing(games, id, { fell = 0, kept = () => true } = {}) {
  const at = games.findIndex((game) => game.id === id);
  if (at < 0) return null;
  const game = games[at], before = games.slice(Math.max(0, at - RECENT + 1), at), now = countThemes([game]), all = countThemes([...before, game]);
  const [usual] = teachable(countThemes(before), 3);
  if (usual && !now[usual] && game.moves >= OWN && game.coach && !(usual === 'piece' && fell) && !(usual === 'mated' && game.end === 'lose')) return { kind: 'praise', theme: usual };
  const [theme] = teachable(now, 1).filter((one) => now[one] >= 2 || all[one] >= 3);
  return theme ? { kind: 'again', theme, times: now[theme], all: all[theme], ...(now[theme] >= 2 && game.slips.some((slip) => slip.theme === theme && !slip.same && !kept(slip.ply)) && { undone: true }) } : null;
}

// Hat Chessie das Thema in dieser Partie schon zweimal ganz erklärt? Dann reicht beim dritten Mal ein Schritt. Ein drohendes Matt
// erklärt sie immer ganz, und wo keine Lektion hilft, auch
export const wellKnown = (game, theme) => Boolean(game && theme !== 'mated' && THEMES[theme]?.lesson && game.slips.filter((slip) => slip.halt && !slip.same && slip.theme === theme).length >= 2);

// ---------- „Für Claude kopieren“ ----------
const ENDS = T({ win: 'gewonnen', lose: 'verloren', draw: 'remis' });
const KEYS = T({ go: 'Weiterspielen', retry: 'Nochmals versuchen', show: 'Besseren Zug zeigen', lesson: 'Lektion geöffnet', else: 'anders weitergemacht' });
const day = (ms) => { const date = new Date(ms); return isEnglish() ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : `${date.getDate()}.${date.getMonth() + 1}.`; };
const many = (n, one, more) => (n === 1 ? one : more);
const comma = (n, digits = 1) => n.toFixed(digits).replace('.', isEnglish() ? '.' : ',');
const middle = (list) => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : 0; };
const tally = (list) => Object.entries(list.reduce((all, one) => ({ ...all, [one]: (all[one] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);

const slipLine = ({ move, grade, theme, halt, short, key, sec, heard, again }) => `  ${tr`Zug ${move}: ${GRADES[grade].label}, ${THEMES[theme].name}`}${halt ? `${short ? t(', kurz erklärt') : ''}${key ? tr` – ${KEYS[key]} nach ${sec} s` : ''}${heard === undefined ? '' : heard ? t(', Stimme fertig') : t(', Stimme abgebrochen')}${again === undefined ? '' : again ? t(', danach besser') : t(', danach nicht besser')}` : t(' (ohne Halt)')}`;
const way = (uci) => `${uci.slice(0, 2)}–${uci.slice(2, 4)}${uci[4] ? `=${isEnglish() ? uci[4].toUpperCase() : { q: 'D', r: 'T', b: 'L', n: 'S' }[uci[4]]}` : ''}`;
const RESULTS = T({ no: 'abgelehnt', solved: 'gefunden', shown: 'gezeigt', left: 'abgebrochen' });
const spotLine = ({ move, theme, fen, uci, better, asked, result }) => `  ${tr`Gemerkt zum Wiederholen: Zug ${move}, ${THEMES[theme].name}, gespielt ${way(uci)}, besser ${way(better)}`}${asked && RESULTS[result] ? tr`, am ${day(asked)} angeboten: ${RESULTS[result]}` : ''} ${tr`(Stellung ${fen})`}`;
// (auf Englisch der Titel: Die Kennungen der Lektionen sind deutsch)
const lessonName = (id) => (isEnglish() && LESSONS.find((lesson) => lesson.id === id)?.title) || id;

// Die letzten Partien in Worten und Zahlen, damit der Text im Gespräch ohne weitere Erklärung verständlich ist. done: gelöste Lektionen
export function report(games, { now = Date.now(), done = null } = {}) {
  if (!games.length) return t('Chessies Heft ist noch leer: Auf diesem Gerät wurde noch keine Partie gegen Chessie gespielt.');
  const slips = games.flatMap((game) => game.slips), halts = slips.filter(({ halt }) => halt), clicked = halts.filter(({ key }) => key), voiced = halts.filter(({ heard }) => heard !== undefined), tried = halts.filter(({ again }) => again !== undefined);
  const sum = (key, i) => games.reduce((all, game) => all + game[key][i], 0), moves = sum('depth', 0);
  const lines = [many(games.length, tr`Chessies Heft vom ${day(now)}: ${games.length} Partie auf diesem Gerät`, tr`Chessies Heft vom ${day(now)}: ${games.length} Partien auf diesem Gerät`), '',
    tr`Chessie hat ${halts.length} Mal angehalten, ${comma(halts.length / games.length)} je Partie.`,
    clicked.length && tr`Danach: ${tally(clicked.map(({ key }) => key)).map(([key, n]) => `${n}${isEnglish() ? ' ×' : '-mal'} ${KEYS[key]}`).join(', ')}. In der Mitte ${comma(middle(clicked.map(({ sec }) => sec)), 0)} s bis zum Klick.`,
    tried.length && tr`Nochmals versucht: ${tried.filter(({ again }) => again).length} von ${tried.length} wurden besser.`,
    voiced.length && tr`Die Stimme durfte ${voiced.filter(({ heard }) => heard).length} von ${voiced.length} Malen ausreden.`,
    slips.length && tr`Fehler nach Thema: ${tally(slips.filter(({ same }) => !same).map(({ theme }) => theme)).map(([theme, n]) => `${THEMES[theme].name} ${n}`).join(', ')}.`,
    moves && tr`Rechnen im Schnitt: Tiefe ${comma(sum('depth', 1) / moves, 0)} vor und ${comma(sum('depth', 2) / moves, 0)} nach dem Zug, Urteil nach ${comma(sum('wait', 0) / moves / 1000)} s, höchstens ${comma(Math.max(...games.map(({ wait }) => wait[1])) / 1000)} s.`,
    done !== null && tr`Gelöste Lektionen: ${done}.`].filter((line) => line || line === '');
  // die letzten fünf Partien ganz, die älteren in einer Zeile
  [...games].reverse().forEach((game, i) => {
    const { id, level, color, device, voice, help, coach, end, tips, lessons } = game, side = SIDE[color === 'b' ? 'b' : 'w'], stops = game.slips.filter(({ halt }) => halt).length;
    lines.push(...(i < 6 ? [''] : []), `${day(id)}${isEnglish() ? ':' : ''} ${LEVELS[level].name}, ${ENDS[end] || t('nicht fertig')}, ${many(game.moves, tr`${game.moves} eigener Zug mit ${side}`, tr`${game.moves} eigene Züge mit ${side}`)}, ${t(device)}, ${voice ? `${isEnglish() ? 'voice' : 'Stimme'} ${voice}` : t('ohne Stimme')}, ${isEnglish() ? 'help' : 'Hilfen'}: ${(isEnglish() ? { tip: 'on request', always: 'always', off: 'off' } : { tip: 'Tipp', always: 'immer', off: 'aus' })[help] || help}${coach ? '' : t(', Fehler nicht erklärt')}${tips ? many(tips, tr`, ${tips} Tipp geholt`, tr`, ${tips} Tipps geholt`) : ''}${lessons.length ? tr`, Lektion geöffnet: ${lessons.map(lessonName).join(', ')}` : ''}${i < 5 ? '' : many(stops, tr`, ${stops} Halt`, tr`, ${stops} Halte`)}`);
    if (i < 5) lines.push(...game.slips.map(slipLine), ...[spotOf(game)].filter(Boolean).map(spotLine));
  });
  return lines.join('\n');
}
