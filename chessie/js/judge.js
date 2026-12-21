// Bewertungen in Worte fassen, Züge einstufen, deutsche Schreibweise, Spielstufen. Reine Funktionen ohne Browser.

// ---------- Schreibweise ----------
export const PIECE = {
  p: { name: 'Bauer', den: 'den Bauern', der: 'Der Bauer', dein: 'dein Bauer', letter: '' },
  n: { name: 'Springer', den: 'den Springer', der: 'Der Springer', dein: 'dein Springer', letter: 'S' },
  b: { name: 'Läufer', den: 'den Läufer', der: 'Der Läufer', dein: 'dein Läufer', letter: 'L' },
  r: { name: 'Turm', den: 'den Turm', der: 'Der Turm', dein: 'dein Turm', letter: 'T' },
  q: { name: 'Dame', den: 'die Dame', der: 'Die Dame', dein: 'deine Dame', letter: 'D' },
  k: { name: 'König', den: 'den König', der: 'Der König', dein: 'dein König', letter: 'K' },
};
// mit Besitzer: whose 'dein' | 'gegner'; akk: wen?  „dein Läufer“, „deinen Läufer“, „der gegnerische Läufer“, „die gegnerische Dame“
export function pieceOf(type, whose, akk = false) {
  if (type === 'q') return whose === 'dein' ? 'deine Dame' : 'die gegnerische Dame';
  const name = akk ? PIECE[type].den.slice(4) : PIECE[type].name;
  if (whose === 'dein') return `dein${akk ? 'en' : ''} ${name}`;
  return `${akk ? 'den gegnerischen' : 'der gegnerische'} ${name}`;
}
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const SIDE = { w: 'Weiss', b: 'Schwarz' };

const EN_DE = { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' };
// Nf3 → Sf3, exd8=Q+ → exd8=D+, O-O → 0-0
export const germanSan = (san) => san.replace(/O/g, '0').replace(/[KQRBN]/g, (c) => EN_DE[c]);

// getippter Zug (deutsch) gegen die erlaubten Züge (chess.js verbose); Gross-/Kleinschreibung der Figur,
// x, +, #, = und 0/O sind egal. Mehrdeutig oder unbekannt → null
export function findTypedMove(text, moves) {
  const clean = (s) => s.replace(/[x:+#=!?\s-]/g, '').replace(/O/gi, '0');
  const typed = clean(text);
  if (!typed) return null;
  const exact = moves.filter((m) => clean(germanSan(m.san)) === typed || m.from + m.to + (m.promotion || '') === typed.toLowerCase());
  if (exact.length === 1) return exact[0];
  const loose = moves.filter((m) => clean(germanSan(m.san)).toLowerCase() === typed.toLowerCase());
  if (loose.length === 1) return loose[0];
  // Umwandlung ohne Angabe: Dame
  const promo = moves.filter((m) => m.promotion === 'q' && clean(germanSan(m.san)).slice(0, -1).toLowerCase() === typed.toLowerCase());
  return promo.length === 1 ? promo[0] : null;
}

// ---------- Bewertung ----------
// score: { cp } oder { mate }, aus Sicht der Seite am Zug. flip dreht die Sicht um.
export const flip = (score) => (score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp });
export const forWhite = (score, turn) => (turn === 'w' ? score : flip(score));

// Gewinnchance in % (Formel von Lichess); mate 0 = die Seite am Zug ist schon matt
export function winChance(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

// Welche Figur bei der Umwandlung? scores: { q, r, b, n }, je eine Bewertung aus Sicht des Ziehenden ({ cp } oder
// { mate }, mate 1 = sofort matt), dazu stalemate: true, wenn der Gegner danach patt ist.
// Ergebnis { best, words }: die beste Wahl und zu jeder Figur zwei Worte. prefer: Figur, die bei Gleichstand gewinnt
export function ratePromotions(scores, prefer = 'q') {
  const worth = (s) => (s.mate === undefined ? s.cp : s.mate > 0 ? 100000 - s.mate : -100000 - s.mate);
  const types = Object.keys(scores).sort((a, b) => worth(scores[b]) - worth(scores[a]));
  const top = scores[types[0]], lost = (type) => winChance(top) - winChance(scores[type]);
  const best = scores[prefer] && lost(prefer) < 1 && (top.mate !== 1 || scores[prefer].mate === 1) ? prefer : types[0];
  const words = {};
  for (const type of types) {
    if (type === best) words[type] = scores[type].mate === 1 ? 'Matt! Beste Wahl' : 'Beste Wahl';
    else if (scores[type].mate === 1) words[type] = 'Auch matt';
    else if (scores[type].stalemate) words[type] = 'Patt!';
    else words[type] = lost(type) < 5 ? 'Auch gut' : lost(type) < 20 ? 'Schwächer' : 'Viel schwächer';
  }
  return { best, words };
}

export function scoreText(white) {
  if (white.mate !== undefined) return white.mate === 0 ? 'matt' : `${white.mate > 0 ? '+' : '−'}M${Math.abs(white.mate)}`;
  const value = Math.abs(white.cp / 100).toFixed(1).replace('.', ',');
  if (value === '0,0') return '0,0';
  return (white.cp > 0 ? '+' : '−') + value;
}

export function scoreWords(white) {
  if (white.mate !== undefined) return `${white.mate > 0 ? SIDE.w : SIDE.b} setzt matt in ${Math.abs(white.mate)}`;
  const chance = winChance(white);
  const side = chance >= 50 ? SIDE.w : SIDE.b;
  const lead = Math.abs(chance - 50);
  if (lead < 5) return 'Ausgeglichen';
  if (lead < 14) return `${side} steht leicht besser`;
  if (lead < 30) return `${side} steht klar besser`;
  return `${side} steht auf Gewinn`;
}

// ---------- Einstufung des eigenen Zugs ----------
// before: Bewertung des besten Zugs, after: Bewertung nach dem gespielten Zug – beide aus Sicht des Spielers.
// Schwellen wie Lichess: 5, 10 und 15 Prozentpunkte Gewinnchance
export const GRADES = {
  best: { label: 'Bester Zug', mark: '★' },
  good: { label: 'Gut', mark: '✓' },
  inaccuracy: { label: 'Ungenau', mark: '?!' },
  mistake: { label: 'Fehler', mark: '?' },
  blunder: { label: 'Patzer', mark: '??' },
};
export function gradeMove(before, after, isBest = false) {
  const loss = Math.max(0, winChance(before) - winChance(after));
  let grade = 'good';
  if (isBest || loss < 0.5) grade = isBest ? 'best' : 'good';
  else if (loss >= 15) grade = 'blunder';
  else if (loss >= 10) grade = 'mistake';
  else if (loss >= 5) grade = 'inaccuracy';
  return { grade, loss };
}

// ---------- Spielstufen ----------
// Unter 1320 Elo kann Stockfish sich nicht selbst bremsen; die ersten drei Stufen wählen darum mit Absicht
// schwächere Züge: slip = Anteil ganz zufälliger Züge, spread = wie viele Prozentpunkte Gewinnchance ein Zug
// typischerweise schlechter sein darf.
export const LEVELS = [
  { name: 'Anfänger', hint: 'macht oft grobe Fehler', slip: 0.3, spread: 22, multipv: 12, movetime: 350 },
  { name: 'Leicht', hint: 'macht ab und zu grobe Fehler', slip: 0.12, spread: 12, multipv: 10, movetime: 350 },
  { name: 'Mittel', hint: 'übersieht manches', slip: 0.04, spread: 5, multipv: 8, movetime: 400 },
  { name: 'Geübt', hint: 'etwa 1400 Elo', elo: 1400, multipv: 4, movetime: 500 },
  { name: 'Stark', hint: 'etwa 1900 Elo', elo: 1900, multipv: 4, movetime: 600 },
  { name: 'Voll', hint: 'Stockfish ohne Bremse', multipv: 1, movetime: 1000 },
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
