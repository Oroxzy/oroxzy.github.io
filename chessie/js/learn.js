// Lernen: führt durch die Lektionen aus lessons.js – zeigt, stellt Aufgaben auf dem Brett, prüft die Antwort und merkt
// sich den Fortschritt. Das Brett gehört app.js; hier läuft alles über this.board(). Jeder Schritt hat eine eigene
// Nummer (token): Was zu einem alten Schritt gehört und später fertig wird, verfällt.
import { LESSONS } from './lessons.js';
import { SAYINGS, openPosition, withTurn, playOn, taskPosition, meets, wrongText, starPath, isTask, isDone, refutation, proofArrows, guards, squareHint, pieceName, pieceSaid, STARS_SHORT, starsPar, namesPieces, longReplies } from './lesson-rules.js';
import { uciOf, fromUci } from './game.js';
import { findTypedMove, looksLikeMove, asksPromotion } from './judge.js';
import { TYPE_HELP, findSaidMove } from './phrases.js';
import { sfx, moveCues } from './sound.js';
import { say, follow, hush, prepare, spoken } from './voice.js';
import { glow } from './glow.js';
import { showResult, hideResult, danceRow } from './notice.js';
import { t, tr } from './lang.js';

const $ = (id) => document.getElementById(id);
const STORE = 'chessie-learn';
const DEMO_FIRST = 1100, DEMO_STEP = 650;    // Pause vor dem ersten und zwischen den vorgeführten Zügen (ms)
const PROOF = 2000;                          // Pause vor dem ersten Zug, wenn nach der Lösung erst noch Pfeile zu sehen sind
const AFTER = { best: 0.55, mistake: 0.4, draw: 0.9, tip: 0.35, win: 1.7 };  // so lange hat der Klang Vorrang vor der Stimme (s)
const SHOW_WRONG = 1300, SHOW_WHY = 2600;    // so lange bleibt ein falscher Zug stehen; länger, wenn Pfeile zeigen, warum
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// sechs Figuren, die Hauptfigur der Lektion in der Mitte

export class Learn {
  // board(): das sichtbare Brett; engine; askPromotion(farbe, { rate, now }) und closePromotion(); pieceImage(farbe, art); onPlay(): zum Spiel gegen Stockfish
  constructor(options) {
    Object.assign(this, options);
    this.active = false;
    this.token = 0;
    this.solved = {};            // Lektion → gelöste Schritte
    this.lesson = 0;
    this.step = 0;
    this.praise = 0;
    this.restore();
    this.reset();
    $('lessonNext').onclick = () => this.next();
    $('lessonBack').onclick = () => this.back();
    $('lessonTip').onclick = () => this.tip();
    $('lessonAgain').onclick = () => this.start();
    $('lessonSay').onclick = () => this.speak();
    $('lessonList').onclick = (event) => { const button = event.target.closest('button'); if (button) this.open(Number(button.dataset.lesson)); };
  }

  // ---------- Fortschritt ----------
  restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE)) || {};
      for (const { id, steps } of LESSONS) if (Array.isArray(saved.solved?.[id])) this.solved[id] = saved.solved[id].filter((i) => steps[i] && isTask(steps[i]));
      const lesson = LESSONS.findIndex((l) => l.id === saved.at?.[0]);
      if (lesson >= 0) { this.lesson = lesson; this.step = Math.max(0, Math.min(Number(saved.at[1]) || 0, LESSONS[lesson].steps.length - 1)); }
    } catch { /* kaputt oder ohne Speicher: von vorn */ }
  }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify({ at: [this.here.id, this.step], solved: this.solved })); } catch { /* ohne Speicher geht es auch */ }
  }

  get here() { return LESSONS[this.lesson]; }
  get now() { return this.here.steps[this.step]; }
  done(index) { return isDone(LESSONS[index], this.solved[LESSONS[index].id]); }

  // ---------- Schritte ----------
  open(lesson, step = 0) {
    this.lesson = Math.max(0, Math.min(LESSONS.length - 1, lesson));
    this.step = step;
    this.start();
  }

  // Betriebsart Lernen betreten (oder darin neu zeichnen)
  enter() { if (this.active) this.draw(); else { this.active = true; this.start(); } }

  leave() {
    this.active = false;
    this.token++;
    glow('lesson', null);
    this.closePromotion();
    hush();
    hideResult($('noticeResult'));
    const board = this.board();
    board.selected = null;
    board.marks.goals = [];
    board.marks.names = {};
    board.shownFen = null;
  }

  reset() {
    const step = this.now;
    this.token++;
    this.chess = openPosition(step.fen);
    this.side = taskPosition(step).turn();
    this.last = [];
    this.arrows = this.given();
    this.hint = step.hint || [];
    this.left = [...(step.stars || [])];
    this.from = step.from || null;
    this.status = isTask(step) ? 'open' : 'show';   // show | open | busy | solved | lost
    this.message = null;                            // { tone: 'good' | 'bad' | 'tip', text }
    this.asked = 0;
    this.count = 0;
    this.tips = 0;
    this.wrongChoices = [];
    this.takeBack = null;                           // solange ein falscher Zug steht: nimmt ihn sofort zurück
    this.right = false;                             // der Zug läuft noch, löst die Aufgabe aber schon
  }

  // die Pfeile, die zur Aufgabe gehören
  given() { return (this.now.arrows || []).map(([from, to, kind = 'rank1']) => ({ from, to, kind })); }

  async start() {
    this.reset();
    const token = this.token, step = this.now;
    this.closePromotion();
    this.engine.cancel();
    hideResult($('noticeResult'));
    this.board().selected = null;
    // nach „Weiter“ soll die Eingabetaste eine neue Aufgabe nicht gleich überspringen
    if (isTask(step) && document.activeElement === $('lessonNext')) $('lessonCard').focus({ preventScroll: true });
    this.save();
    if (step.lead) this.status = 'busy';
    this.place();
    this.draw();
    this.reveal();
    this.speak();
    prepare([step.done, ...(step.ask || []).map((a) => a.say), this.here.steps[this.step + 1]?.text]);
    if (step.lead) {
      if (!(await this.run(step.lead, token))) return;
      this.status = 'open';
      this.draw();
    }
    if (step.demo) await this.run(step.demo, token);
  }

  // Jeder Schritt beginnt beim Brett (aus der Liste gewählt, steht man am Handy weiter unten)
  reveal() {
    const place = (element) => element.getBoundingClientRect(), rim = document.querySelector('.board-rim') || document.querySelector('.board-wrap'), card = $('lessonCard');
    if (place(rim).top < 0) window.scrollBy(0, place(rim).top);
    if (place(card).top < 0) window.scrollBy(0, place(card).top - 6);
    this.uncover();
  }

  // Verdecken die Knöpfe den Text, oder ist das Brett unten abgeschnitten, beginnt die Seite beim Brett. Immer ganz, nie nur ein
  // Stück: Sonst stünde das Brett in jedem Schritt woanders. Wird es erst später in der Lektion eng (tight), steht das Brett schon
  // vom ersten Schritt an dort, statt bei der ersten langen Antwort zu springen. Nur wenn auch das nicht reicht (kleines Handy,
  // sehr grosse Schrift), rutscht es für den Text oder die Meldung noch höher, höchstens um zwei Fünftel
  uncover() {
    // beim Öffnen der Seite ist noch nicht alles an seinem Platz (app.js arrange)
    if (document.readyState !== 'complete') { window.addEventListener('load', () => requestAnimationFrame(() => requestAnimationFrame(() => { if (this.active) this.uncover(); })), { once: true }); return; }
    const place = (element) => element.getBoundingClientRect(), wrap = document.querySelector('.board-wrap'), rim = document.querySelector('.board-rim') || wrap, top = place(rim).top;
    const under = () => Math.max(...['lessonText', 'lessonAsk', 'lessonChoices', 'lessonResult'].map((id) => place($(id)).bottom)) + 6 - place($('lessonNext')).top;
    const end = place(rim).bottom;
    // Handy quer: Der Rahmen klebt 2 Punkte unter dem Rand, weiter hinauf geht es nicht
    if (top > 4 && (under() > 0 || end + 4 > innerHeight || this.tight())) window.scrollBy(0, top);
    const more = Math.min(under(), place(rim).top + place(wrap).height * 0.4);
    if (more > 0 && place($('lessonCard')).top >= place(wrap).bottom) window.scrollBy(0, more);
  }

  // Reichen in dieser Lektion einmal Text und längste Antwort unter die Knöpfe, die am Bildrand kleben (Karte unter dem Brett)?
  // Gemessen an einer unsichtbaren Kopie der Karte, mit der Kopfzeile im Bild; je Lektion und Fenstergrösse einmal
  tight() {
    const body = document.querySelector('.lesson-body'), row = document.querySelector('.lesson-buttons'), key = [this.lesson, innerWidth, innerHeight, body.offsetWidth].join();
    if (getComputedStyle(row).position !== 'sticky') return false;
    if (this.fit?.key === key) return this.fit.tight;
    const place = (element) => element.getBoundingClientRect(), copy = body.cloneNode(true), part = (id) => copy.querySelector(`#${id}`);
    const put = (id, text) => { part(id).textContent = text || ''; part(id).hidden = !text; };
    Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', minHeight: '0', width: `${body.offsetWidth}px` });
    body.after(copy);
    // so hoch darf der Inhalt sein: von der Karte bis zu „Weiter“, wenn die Knöpfe unten am Bildrand stehen
    const room = innerHeight - (place(row).bottom - place($('lessonNext')).top) - 6 - (place(body).top + scrollY);
    part('lessonResult').className = 'lesson-result bad';
    const tight = this.here.steps.some((step) => {
      part('lessonKind').hidden = !isTask(step);
      put('lessonText', step.text);
      put('lessonNotation', step.notation);
      part('lessonChoices').hidden = step.kind !== 'choice';
      part('lessonChoices').replaceChildren(...(step.options || []).map((label) => Object.assign(document.createElement('button'), { textContent: label })));
      return longReplies(step).some(({ ask, reply }) => {
        put('lessonAsk', ask);
        put('lessonResult', reply);
        return Math.max(...[...copy.children].filter((node) => !node.hidden).map((node) => place(node).bottom)) - place(copy).top > room;
      });
    });
    copy.remove();
    this.fit = { key, tight };
    return tight;
  }

  next() {
    if (this.step + 1 < this.here.steps.length) { this.step++; this.start(); return; }
    // „Fertig“, während der letzte Zug noch läuft: zuerst steht er, dann kommt der Schluss
    if (this.right && this.status === 'busy') { this.board().settle(); setTimeout(() => this.finish()); } else this.finish();
  }

  back() {
    if (this.step > 0) { this.step--; this.start(); } else if (this.lesson > 0) this.open(this.lesson - 1, LESSONS[this.lesson - 1].steps.length - 1);
  }

  // vorführen: ein Zug nach dem anderen; false, wenn der Schritt inzwischen gewechselt hat
  async run(moves, token, first = DEMO_FIRST) {
    for (const [index, uci] of moves.entries()) {
      await wait(index ? DEMO_STEP : first);
      if (token !== this.token) return false;
      await this.move(uci, 'slow');
      if (token !== this.token) return false;
    }
    return true;
  }

  // Zug auf dem Brett ausführen; das Versprechen erfüllt sich, wenn er zu Ende gelaufen ist
  move(uci, kind) {
    const { chess, move } = playOn(this.chess, uci);
    this.chess = chess;
    this.last = [move.from, move.to];
    this.arrows = [];
    this.hint = [];
    this.board().selected = null;
    return new Promise((resolve) => {
      const cue = moveCues(move, () => { if (chess.inCheck() && !chess.isCheckmate()) setTimeout(() => sfx('check'), 300); });
      this.place({ motion: kind, onCue: cue, onLand: () => { cue('land'); resolve(move); } });
    });
  }

  // Stellung und Markierungen aufs Brett
  place(options = {}) {
    const board = this.board(), chess = this.chess;
    const king = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
    board.flip(isTask(this.now) && this.side === 'b' && this.now.kind === 'move');
    // bei einer offenen Frage steht der König noch: Läge er schon am Boden, wäre die Antwort verraten
    const asking = this.now.kind === 'choice' && this.status !== 'solved';
    board.setPosition(chess.board(), { last: this.last, check: king, mate: king && !asking && chess.isCheckmate() ? king : null, ...options });
    board.shownFen = null;       // app.js zeichnet seine Partie später ganz neu
    this.mark();
  }

  // Sterne, leuchtende Felder, Pfeile und die gewählte Figur
  mark() {
    const board = this.board();
    // Sterne auf gegnerischen Figuren leuchten als Feld, sonst verdeckt die Figur sie
    const covered = this.left.filter((square) => this.chess.get(square));
    board.marks.goals = this.left.filter((square) => !covered.includes(square));
    board.marks.hint = [...this.hint, ...covered];
    // von selbst gewählt: Der erste Klick darauf wählt sie an (mit Klang), statt sie abzuwählen
    if (this.status === 'show' && this.now.select && !this.last.length) board.selected = board.preselected = this.now.select;
    if (this.status === 'open' && this.now.kind === 'stars') board.selected = board.preselected = this.from;
    // explain: zeigt, warum es Schach, Matt oder Patt ist (gesperrte Felder und wer Schach gibt); bei Fragen erst nach der
    // Antwort, beim Vorführen erst am Schluss. Endet ein eigener Zug im Patt, zeigen die Kreuze es in jeder Aufgabe
    const { explain, demo } = this.now, shown = this.status === 'solved' || (this.status === 'show' && (!demo || this.chess.isCheckmate()));
    const stuck = (this.takeBack || this.status === 'lost') && this.chess.isStalemate();
    const why = (explain && (shown || explain === 'immer')) || stuck ? this.explain() : null;
    board.marks.blocked = why ? why.blocked : [];
    board.marks.names = this.now.names || {};
    board.drawMarks();
    board.setArrows(why ? [...this.arrows, ...why.checks] : this.arrows);
  }

  // Für den König am Zug: Nachbarfelder, auf die er nicht darf (eigene Figuren zählen nicht), und die Figuren, die Schach geben
  explain() {
    const chess = this.chess, color = chess.turn(), king = chess.findPiece({ type: 'k', color })[0];
    if (!king) return { blocked: [], checks: [] };
    const free = new Set(chess.moves({ square: king, verbose: true }).map((move) => move.to));
    const file = king.charCodeAt(0) - 97, rank = Number(king[1]), blocked = [];
    for (const df of [-1, 0, 1]) for (const dr of [-1, 0, 1]) {
      const f = file + df, r = rank + dr;
      if ((!df && !dr) || f < 0 || f > 7 || r < 1 || r > 8) continue;
      const square = String.fromCharCode(97 + f) + r;
      if (chess.get(square)?.color !== color && !free.has(square)) blocked.push(square);
    }
    const checks = chess.inCheck() ? chess.attackers(king, color === 'w' ? 'b' : 'w').map((from) => ({ from, to: king, kind: 'threat' })) : [];
    return { blocked, checks };
  }

  // ---------- Bedienung am Brett ----------
  canMove(square) {
    const kind = this.now.kind;
    if (this.status !== 'open' || this.chess.get(square)?.color !== this.side) return false;
    return kind === 'stars' ? square === this.from : kind === 'move' || kind === 'play';
  }

  movesFrom(square) {
    const piece = this.chess.get(square);
    if (!piece) return [];
    const own = this.canMove(square), strong = this.status === 'show';
    const seen = new Set();
    return withTurn(this.chess, piece.color).moves({ square, verbose: true })
      .filter((m) => !seen.has(m.to) && seen.add(m.to)).map((m) => ({ to: m.to, capture: Boolean(m.captured), own, strong }));
  }

  async onMove(from, to) {
    if (!this.canMove(from)) return;
    const options = withTurn(this.chess, this.side).moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length) return;
    let move = options[0];
    if (options.length > 1) {
      const token = this.token;
      // nach dem Pfeil zeigt auch das Fenster, welche Figur gemeint ist
      const best = this.tips >= 2 ? this.now.solution?.[4] : null;
      const choice = await this.askPromotion(this.side, best ? { rate: async () => ({ best, words: { [best]: t('Beste Wahl') } }), now: true } : {});
      if (token !== this.token) return;
      if (!choice) { this.place(); return; }
      move = options.find((m) => m.promotion === choice);
    }
    this.attempt(uciOf(move));
  }

  // jede Figur, die man anwählt, klingt, auch wenn sie in diesem Schritt nicht ziehen darf
  onSelect(square) { if (square && this.chess.get(square)) sfx('select'); }

  // Klick auf ein Feld; true, wenn er hier schon erledigt ist
  onSquare(square) {
    this.takeBack?.();         // steht noch ein falscher Zug da, geht er zurück, und der Klick gilt schon für die Aufgabe
    // Sterne sammeln: Nur eine Figur zieht. Sie bleibt gewählt, auch wenn man danebenklickt
    if (this.now.kind === 'stars' && this.status === 'open' && square !== this.from) {
      if (this.board().selected !== this.from) this.mark();
      return !this.movesFrom(this.from).some((move) => move.to === square);
    }
    if (this.now.kind !== 'find') return false;
    if (this.status === 'open') this.find(square);
    return true;
  }

  // Feld oder Zug aus dem Textfeld; gibt eine Fehlermeldung oder '' zurück
  typed(text) {
    this.takeBack?.();
    if (this.now.kind === 'find' && this.status === 'open') {
      const square = text.trim().toLowerCase();
      if (!/^[a-h][1-8]$/.test(square)) return t('Schreib ein Feld, zum Beispiel e4.');
      this.find(square);
      return '';
    }
    if (this.status !== 'open' || this.now.kind === 'choice') return t('Hier ist gerade kein Zug gefragt.');
    const moves = withTurn(this.chess, this.side).moves({ verbose: true }).filter((m) => this.canMove(m.from));
    const move = findTypedMove(text, moves) || findSaidMove(text, moves);
    if (!move) return looksLikeMove(text) ? t('Diesen Zug gibt es hier nicht.') : TYPE_HELP;
    if (asksPromotion(move, text)) this.onMove(move.from, move.to); else this.attempt(uciOf(move));
    return '';
  }

  find(square) {
    const ask = this.now.ask[this.asked];
    this.arrows = this.given();
    if (ask.squares.includes(square)) {
      this.asked++;
      this.hint = [square];
      this.message = null;
      if (this.asked === this.now.ask.length) { this.solve(); return; }
      sfx('tip');
      this.mark();
      this.draw();
      say(this.now.ask[this.asked].say, AFTER.tip);
      return;
    }
    sfx('mistake');
    // fast richtig (angegriffen, aber beschützt): ein eigener Satz, und das Brett zeigt Angreifer und Beschützer
    if (ask.why?.[square]) { this.arrows = guards(this.chess, square); this.mark(); this.tell('bad', ask.why[square], AFTER.mistake); return; }
    this.mark();
    if (namesPieces(this.chess)) this.tell('bad', tr`Das ist ${pieceName(this.chess.get(square))}.`, AFTER.mistake, pieceSaid(this.chess.get(square)));
    else this.tell('bad', tr`Das ist ${square}. ${squareHint(ask.squares[0])}`, AFTER.mistake, squareHint(ask.squares[0]));
  }

  choose(index) {
    if (this.status !== 'open') return;
    if (index === this.now.answer) { this.solve(); if (this.now.then) this.run(this.now.then, this.token); return; }
    if (!this.wrongChoices.includes(index)) this.wrongChoices.push(index);
    sfx('mistake');
    if (!this.now.explain) { this.arrows = proofArrows(this.now, null, this.chess); this.mark(); }
    this.tell('bad', this.now.why[index], AFTER.mistake);
  }

  // einen eigenen Zug ausführen und beurteilen
  async attempt(uci) {
    const step = this.now, token = this.token, before = { chess: this.chess, last: this.last, arrows: this.arrows, hint: this.hint };
    const next = playOn(this.chess, uci);
    this.status = 'busy';
    this.message = null;
    // richtig: zählt ab sofort. Ein Matt läuft über eine Sekunde (der König fällt), und so lange stünde sonst „Überspringen“ da
    this.right = step.kind === 'move' ? meets(step.goal, next.move, next.chess) : step.kind === 'play' && next.chess.isCheckmate();
    if (this.right) this.credit();
    this.engine.cancel();
    this.draw();
    const move = await this.move(uci, 'fast');
    if (token !== this.token) return;
    this.count++;
    if (step.kind === 'stars') { this.collect(move); return; }
    if (step.kind === 'play') { await this.answer(token); return; }
    if (meets(step.goal, move, this.chess)) {
      this.solve('', '', move);
      if (step.then) await this.run(step.then, token, this.arrows.length ? PROOF : DEMO_FIRST);
      return;
    }
    sfx('mistake');
    // Pfeile und Felder zeigen, was der Satz sagt; danach geht der Zug zurück. Ein Klick aufs Brett nimmt ihn gleich zurück
    const back = () => {
      this.takeBack = null;
      Object.assign(this, before, { status: 'open' });
      this.place({ motion: 'fast' });
      this.draw();
    };
    this.takeBack = back;
    const { arrows, hint, note } = refutation(step, move, this.chess), text = wrongText(step, move, this.chess);
    Object.assign(this, { arrows, hint });
    this.mark();
    this.tell('bad', note ? `${text} ${note}` : text, AFTER.mistake, text);
    await wait(this.arrows.length || this.hint.length || this.chess.isStalemate() ? SHOW_WHY : SHOW_WRONG);
    if (token === this.token && this.takeBack === back) back();
  }

  collect(move) {
    const hit = this.left.includes(move.to);
    this.from = move.to;
    this.left = this.left.filter((square) => square !== move.to);
    if (hit) this.board().collectStar(move.to);       // die Figur steht jetzt auf dem Feld: Der Stern verglüht (ohne zu bremsen)
    if (!this.left.length) {
      const short = this.count <= this.now.par;
      this.solve(short ? tr`${this.count} Züge. ${STARS_SHORT}` : tr`Du hast ${this.count} Züge gebraucht. ${starsPar(this.now.par)}`, short ? STARS_SHORT : starsPar(this.now.par));
      return;
    }
    if (hit) sfx('tip');
    this.chess = withTurn(this.chess, this.side);
    this.status = 'open';
    this.arrows = this.given();                         // „Der Turm bewacht die dritte Reihe“ gilt auch nach dem ersten Schritt
    this.mark();
    this.draw();
  }

  // Spiel bis zum Matt: Ende prüfen, sonst antwortet Stockfish
  async answer(token) {
    if (this.chess.isCheckmate()) { this.solve(this.count === 1 ? t('Matt in einem Zug.') : tr`Matt in ${this.count} Zügen.`); return; }
    if (this.chess.isStalemate()) { this.lose(wrongText(this.now, null, this.chess)); return; }
    if (this.count >= this.now.limit) { this.lose(SAYINGS.limit); return; }
    const legal = this.chess.moves({ verbose: true }).map(uciOf);
    let reply = null;
    try { reply = (await this.engine.search({ fen: this.chess.fen(), movetime: 300 })).best; } catch { /* ohne Stockfish: irgendein Zug */ }
    if (token !== this.token) return;
    await this.move(legal.includes(reply) ? reply : legal[Math.floor(Math.random() * legal.length)], 'slow');
    if (token !== this.token) return;
    if (this.chess.isInsufficientMaterial()) { this.lose(SAYINGS.lost); return; }
    this.status = 'open';
    this.draw();
  }

  // die Aufgabe gilt als gelöst
  credit() {
    const { id } = this.here;
    this.solved[id] = [...new Set([...(this.solved[id] || []), this.step])];
    this.save();
  }

  // extra: Zusatz auf dem Bildschirm, spokenExtra: was davon vorgelesen wird (eine Aufnahme)
  // move: der Lösungszug, von ihm gehen die Pfeile der Lösung aus
  solve(extra = '', spokenExtra = '', move = null) {
    const step = this.now;
    this.status = 'solved';
    this.credit();
    // „Richtig! Richtig. Solange …“: dann das nächste Lob
    const words = SAYINGS.praise, next = () => words[this.praise++ % words.length], first = next();
    const praise = step.done?.startsWith(first.slice(0, -1)) ? next() : first;
    this.message = { tone: 'good', text: [praise, step.done, extra].filter(Boolean).join(' ') };
    this.arrows = proofArrows(step, move, this.chess);
    this.board().selected = null;
    if (step.kind === 'choice') this.place(); else this.mark();
    this.draw();
    if (this.chess.isCheckmate()) this.board().celebrate(this.chess.turn() === 'w' ? 'b' : 'w');      // gelöstes Matt: die Figuren jubeln
    sfx('best');
    say([praise, step.done, spokenExtra].filter(Boolean), AFTER.best);
    $('lessonNext').focus({ preventScroll: true });
  }

  lose(text) {
    this.status = 'lost';
    this.mark();
    sfx('draw');
    this.tell('bad', text, AFTER.draw);
  }

  // pause: Text auch vorlesen, nach so vielen Sekunden; spoken: was vorgelesen wird, wenn es nicht der ganze Text ist
  tell(tone, text, pause = 0, spoken = text) {
    this.message = { tone, text };
    if (pause) say(spoken, pause);
    this.draw();
  }

  // Tipp: zuerst in Worten, beim zweiten Mal als Pfeil
  async tip() {
    this.takeBack?.();
    const step = this.now, token = this.token;
    if (this.status !== 'open') return;
    sfx('tip');
    this.tips++;
    if (step.kind === 'find') { this.hint = [step.ask[this.asked].squares[0]]; this.mark(); return; }
    if (step.kind === 'move' && this.tips === 1) { this.tell('tip', step.tip, AFTER.tip); return; }
    let uci = step.solution;
    if (step.kind === 'stars') uci = starPath(this.chess, this.from, this.left)?.[0];
    if (step.kind === 'play') {
      const fen = this.chess.fen();
      this.tell('tip', t('Chessie sucht einen guten Zug …'));
      try { uci = (await this.engine.search({ fen, movetime: 700 })).best; } catch { uci = null; }
      if (token !== this.token || this.status !== 'open' || this.chess.fen() !== fen) return;
    }
    if (!uci) { this.tell('tip', SAYINGS.dead, AFTER.tip); return; }
    // rote Pfeile gehören zur Aufgabe („Der Turm greift deine Dame an“) und bleiben stehen, blass: „Der Pfeil“ ist jetzt der blaue
    this.arrows = [...this.arrows.filter((arrow) => arrow.kind === 'threat').map((arrow) => ({ ...arrow, faded: true })), { ...fromUci(uci), kind: 'rank1' }];
    this.mark();
    this.tell('tip', SAYINGS.arrow, AFTER.tip);
  }

  // ---------- Ende der Lektion ----------
  finish() {
    const index = this.lesson, lesson = this.here, done = this.done(index), last = index === LESSONS.length - 1;
    const open = lesson.steps.findIndex((step, i) => isTask(step) && !(this.solved[lesson.id] || []).includes(i));
    const onward = last ? { label: t('Gegen Chessie spielen'), run: () => this.onPlay() } : { label: t('Nächste Lektion'), run: () => this.open(index + 1) };
    sfx(done ? 'win' : 'tip');
    say(done ? [SAYINGS.done, lesson.learned] : SAYINGS.open, done ? AFTER.win : AFTER.tip);
    showResult($('noticeResult'), { kind: done ? 'win' : 'draw', title: done ? t('Geschafft!') : t('Fast!'), word: tr`Lektion ${index + 1}: ${lesson.title}`, text: done ? lesson.learned : SAYINGS.open }, {
      image: this.pieceImage('w', lesson.piece || 'k'),
      // geschafft: eine Reihe Figuren tanzt, die der Lektion in der Mitte
      dancers: done ? danceRow(lesson.piece || 'k').map((type) => this.pieceImage('w', type)) : [],
      actions: done ? [onward, { label: t('Nochmals üben'), run: () => this.open(index) }] : [{ label: t('Offene Aufgabe'), run: () => this.open(index, open) }, onward],
    });
  }

  // was gerade auf der Karte steht, vorlesen; after: erst nach dem, was schon gesprochen wird (z. B. der Begrüssung)
  speak(after = false) {
    const ask = this.now.ask?.[this.asked]?.say;
    (after ? follow : say)(this.status === 'solved' ? this.now.done : [this.now.text, ask]);
  }

  // ---------- Anzeige ----------
  draw() {
    const { here, now: step } = this, total = here.steps.length;
    const task = isTask(step), solved = this.status === 'solved', lost = this.status === 'lost', ready = !task || solved || this.right;
    $('lessonTitle').textContent = here.title;
    $('lessonStep').textContent = tr`Schritt ${this.step + 1} von ${total}`;
    $('lessonKind').hidden = !task;
    if ($('lessonText').textContent !== step.text) $('lessonText').textContent = step.text;
    $('lessonNotation').textContent = step.notation || '';
    $('lessonNotation').hidden = !step.notation;
    const ask = step.kind === 'find' && !solved ? step.ask[this.asked].say : '';
    $('lessonAsk').textContent = ask;
    $('lessonAsk').hidden = !ask;
    const result = $('lessonResult');
    result.className = `lesson-result ${this.message?.tone || ''}`;
    const said = this.message?.text || '', fresh = result.textContent !== said;
    if (fresh) result.textContent = said;
    this.drawChoices(solved);

    $('lessonBack').disabled = this.step === 0 && this.lesson === 0;
    $('lessonTip').hidden = !['find', 'stars', 'move', 'play'].includes(step.kind) || solved || lost;
    $('lessonTip').disabled = this.status === 'busy' && !this.takeBack;
    $('lessonAgain').hidden = !(step.demo || lost || ((step.kind === 'stars' || step.kind === 'play') && this.count > 0));
    $('lessonAgain').textContent = step.demo ? t('Nochmals zeigen') : t('Von vorn');
    const next = $('lessonNext');
    next.textContent = ready ? (this.step + 1 < total ? t('Weiter') : t('Fertig')) : t('Überspringen');
    next.classList.toggle('primary', ready);
    // „Weiter“ leuchtet golden, sobald es weitergehen kann und die Stimme ausgeredet hat. Ein neuer Schritt oder eine
    // gelöste Aufgabe fängt von vorn an; „Nochmals hören“ löscht es nicht
    glow('lesson', ready && !(task && !solved) ? next : null, { key: String(this.token), after: spoken() });

    this.drawList();
    $('topPlayer').innerHTML = `<strong>${tr`Lektion ${this.lesson + 1} von ${LESSONS.length}`}</strong>`;
    const counts = {
      find: () => tr`Gefunden: ${this.asked} von ${step.ask.length}`,
      stars: () => tr`Sterne: ${step.stars.length - this.left.length} von ${step.stars.length} · Züge: ${this.count}`,
      play: () => tr`Züge: ${this.count} von höchstens ${step.limit}`,
    };
    $('bottomPlayer').innerHTML = `<strong>${counts[step.kind] ? counts[step.kind]() : task ? (ready ? t('Gelöst') : t('Du bist dran')) : t('Schau zu')}</strong>`;
    const bar = $('evalBar'), part = Math.round(((this.step + (ready ? 1 : 0)) / total) * 100);
    bar.className = 'eval-bar progress';
    bar.firstElementChild.style.width = `${part}%`;
    bar.lastElementChild.textContent = '';
    bar.setAttribute('aria-label', tr`Lektion zu ${part} Prozent durchgearbeitet`);
    if (fresh && said) this.uncover();
  }

  drawChoices(solved) {
    const step = this.now, box = $('lessonChoices');
    box.hidden = step.kind !== 'choice';
    if (box.hidden) { box.replaceChildren(); return; }
    box.replaceChildren(...step.options.map((label, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      // solange der Zug davor noch läuft, nimmt choose() keine Antwort an
      button.disabled = this.status === 'busy' || (solved ? index !== step.answer : this.wrongChoices.includes(index));
      if (solved && index === step.answer) button.className = 'right';
      button.onclick = () => this.choose(index);
      return button;
    }));
  }

  drawList() {
    const list = $('lessonList');
    const finished = LESSONS.filter((_, index) => this.done(index)).length;
    $('lessonCount').textContent = tr`${finished} von ${LESSONS.length} geschafft`;
    const focused = document.activeElement?.closest?.('#lessonList button')?.dataset.lesson;
    list.replaceChildren(...LESSONS.map((lesson, index) => {
      const item = document.createElement('li'), button = document.createElement('button');
      const done = this.done(index);
      button.type = 'button';
      button.dataset.lesson = index;
      button.className = [index === this.lesson && 'current', done && 'done'].filter(Boolean).join(' ');
      if (index === this.lesson) button.setAttribute('aria-current', 'step');
      button.innerHTML = `<span class="number">${index + 1}</span><span>${lesson.title}</span><span class="tick">${done ? `<span aria-label="${t('geschafft')}">✓</span>` : ''}</span>`;
      item.append(button);
      return item;
    }));
    if (focused !== undefined) list.querySelector(`[data-lesson="${focused}"]`)?.focus({ preventScroll: true });
    if (this.listed !== this.lesson) {
      const now = list.children[this.lesson];
      list.scrollTop = now.offsetTop - list.offsetTop - (list.clientHeight - now.clientHeight) / 2;
      this.listed = this.lesson;
    }
  }
}
