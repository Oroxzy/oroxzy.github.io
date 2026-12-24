// Lernen: führt durch die Lektionen aus lessons.js – zeigt, stellt Aufgaben auf dem Brett, prüft die Antwort und merkt
// sich den Fortschritt. Das Brett gehört app.js; hier läuft alles über this.board(). Jeder Schritt hat eine eigene
// Nummer (token): Was zu einem alten Schritt gehört und später fertig wird, verfällt.
import { LESSONS } from './lessons.js';
import { SAYINGS, openPosition, withTurn, playOn, taskPosition, meets, wrongText, starPath, isTask, isDone, squareHint, pieceName, pieceSaid, STARS_SHORT, starsPar, namesPieces } from './lesson-rules.js';
import { uciOf, fromUci } from './game.js';
import { findTypedMove, looksLikeMove, asksPromotion } from './judge.js';
import { TYPE_HELP, findSaidMove } from './phrases.js';
import { sfx, moveCues } from './sound.js';
import { say, follow, hush, prepare, spoken } from './voice.js';
import { showResult, hideResult, danceRow } from './notice.js';

const $ = (id) => document.getElementById(id);
const STORE = 'chessie-learn';
const DEMO_FIRST = 1100, DEMO_STEP = 650;    // Pause vor dem ersten und zwischen den vorgeführten Zügen (ms)
const AFTER = { best: 0.55, mistake: 0.4, draw: 0.9, tip: 0.35, win: 1.7 };  // so lange hat der Klang Vorrang vor der Stimme (s)
const SHOW_WRONG = 1300;                     // so lange bleibt ein falscher Zug stehen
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
    this.closePromotion();
    hush();
    hideResult($('noticeResult'));
    const board = this.board();
    board.selected = null;
    board.marks.goals = [];
    board.shownFen = null;
  }

  reset() {
    const step = this.now;
    this.token++;
    this.chess = openPosition(step.fen);
    this.side = taskPosition(step).turn();
    this.last = [];
    this.arrows = (step.arrows || []).map(([from, to, kind = 'rank1']) => ({ from, to, kind }));
    this.hint = step.hint || [];
    this.left = [...(step.stars || [])];
    this.from = step.from || null;
    this.status = isTask(step) ? 'open' : 'show';   // show | open | busy | solved | lost
    this.message = null;                            // { tone: 'good' | 'bad' | 'tip', text }
    this.asked = 0;
    this.count = 0;
    this.tips = 0;
    this.wrongChoices = [];
  }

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

  // Handy hoch: Das Brett kommt ins Bild (aus der Liste gewählt, steht man weiter unten), und der Text steht über den Knöpfen
  reveal() {
    const place = (id) => $(id).getBoundingClientRect(), wrap = () => document.querySelector('.board-wrap').getBoundingClientRect();
    if (wrap().top < -wrap().height * 0.3) window.scrollBy(0, wrap().top - 6);
    if (place('lessonCard').top < 0) window.scrollBy(0, place('lessonCard').top - 6);
    const by = Math.min(Math.max(place('lessonText').bottom, place('lessonAsk').bottom, place('lessonChoices').bottom) + 6 - place('lessonNext').top, wrap().top - 4);
    if (by > 0) window.scrollBy(0, by);
  }

  next() {
    if (this.step + 1 < this.here.steps.length) { this.step++; this.start(); } else this.finish();
  }

  back() {
    if (this.step > 0) { this.step--; this.start(); } else if (this.lesson > 0) this.open(this.lesson - 1, LESSONS[this.lesson - 1].steps.length - 1);
  }

  // vorführen: ein Zug nach dem anderen; false, wenn der Schritt inzwischen gewechselt hat
  async run(moves, token) {
    for (const [index, uci] of moves.entries()) {
      await wait(index ? DEMO_STEP : DEMO_FIRST);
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
    board.setPosition(chess.board(), { last: this.last, check: king, mate: king && chess.isCheckmate() ? king : null, ...options });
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
    // explain: zeigt, warum es Schach, Matt oder Patt ist (gesperrte Felder und wer Schach gibt); bei Fragen erst nach der Antwort
    const why = this.now.explain && ['show', 'solved'].includes(this.status) ? this.explain() : null;
    board.marks.blocked = why ? why.blocked : [];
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
      const choice = await this.askPromotion(this.side, best ? { rate: async () => ({ best, words: { [best]: 'Beste Wahl' } }), now: true } : {});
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
    if (this.now.kind !== 'find') return false;
    if (this.status === 'open') this.find(square);
    return true;
  }

  // Feld oder Zug aus dem Textfeld; gibt eine Fehlermeldung oder '' zurück
  typed(text) {
    if (this.now.kind === 'find' && this.status === 'open') {
      const square = text.trim().toLowerCase();
      if (!/^[a-h][1-8]$/.test(square)) return 'Schreib ein Feld, zum Beispiel e4.';
      this.find(square);
      return '';
    }
    if (this.status !== 'open' || this.now.kind === 'choice') return 'Hier ist gerade kein Zug gefragt.';
    const moves = withTurn(this.chess, this.side).moves({ verbose: true }).filter((m) => this.canMove(m.from));
    const move = findTypedMove(text, moves) || findSaidMove(text, moves);
    if (!move) return looksLikeMove(text) ? 'Diesen Zug gibt es hier nicht.' : TYPE_HELP;
    if (asksPromotion(move, text)) this.onMove(move.from, move.to); else this.attempt(uciOf(move));
    return '';
  }

  find(square) {
    const ask = this.now.ask[this.asked];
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
    if (namesPieces(this.chess)) this.tell('bad', `Das ist ${pieceName(this.chess.get(square))}.`, AFTER.mistake, pieceSaid(this.chess.get(square)));
    else this.tell('bad', `Das ist ${square}. ${squareHint(ask.squares[0])}`, AFTER.mistake, squareHint(ask.squares[0]));
  }

  choose(index) {
    if (this.status !== 'open') return;
    if (index === this.now.answer) { this.solve(); if (this.now.then) this.run(this.now.then, this.token); return; }
    if (!this.wrongChoices.includes(index)) this.wrongChoices.push(index);
    sfx('mistake');
    this.tell('bad', this.now.why[index], AFTER.mistake);
  }

  // einen eigenen Zug ausführen und beurteilen
  async attempt(uci) {
    const step = this.now, token = this.token, before = { chess: this.chess, last: this.last };
    this.status = 'busy';
    this.message = null;
    this.engine.cancel();
    this.draw();
    const move = await this.move(uci, 'fast');
    if (token !== this.token) return;
    this.count++;
    if (step.kind === 'stars') { this.collect(move); return; }
    if (step.kind === 'play') { await this.answer(token); return; }
    if (meets(step.goal, move, this.chess)) {
      this.solve();
      if (step.then) await this.run(step.then, token);
      return;
    }
    sfx('mistake');
    this.tell('bad', wrongText(step, move, this.chess), AFTER.mistake);
    await wait(SHOW_WRONG);
    if (token !== this.token) return;
    Object.assign(this, before, { status: 'open' });
    this.place({ motion: 'fast' });
    this.draw();
  }

  collect(move) {
    const hit = this.left.includes(move.to);
    this.from = move.to;
    this.left = this.left.filter((square) => square !== move.to);
    if (hit) this.board().collectStar(move.to);       // die Figur steht jetzt auf dem Feld: Der Stern verglüht (ohne zu bremsen)
    if (!this.left.length) {
      const short = this.count <= this.now.par;
      this.solve(short ? `${this.count} Züge. ${STARS_SHORT}` : `Du hast ${this.count} Züge gebraucht. ${starsPar(this.now.par)}`, short ? STARS_SHORT : starsPar(this.now.par));
      return;
    }
    if (hit) sfx('tip');
    this.chess = withTurn(this.chess, this.side);
    this.status = 'open';
    this.mark();
    this.draw();
  }

  // Spiel bis zum Matt: Ende prüfen, sonst antwortet Stockfish
  async answer(token) {
    if (this.chess.isCheckmate()) { this.solve(this.count === 1 ? 'Matt in einem Zug.' : `Matt in ${this.count} Zügen.`); return; }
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

  // extra: Zusatz auf dem Bildschirm, spokenExtra: was davon vorgelesen wird (eine Aufnahme)
  solve(extra = '', spokenExtra = '') {
    const { id } = this.here, step = this.now;
    this.status = 'solved';
    this.solved[id] = [...new Set([...(this.solved[id] || []), this.step])];
    const praise = SAYINGS.praise[this.praise++ % SAYINGS.praise.length];
    this.message = { tone: 'good', text: [praise, step.done, extra].filter(Boolean).join(' ') };
    this.arrows = [];
    this.board().selected = null;
    this.mark();
    this.save();
    this.draw();
    if (this.chess.isCheckmate()) this.board().celebrate(this.chess.turn() === 'w' ? 'b' : 'w');      // gelöstes Matt: die Figuren jubeln
    sfx('best');
    say([praise, step.done, spokenExtra].filter(Boolean), AFTER.best);
    $('lessonNext').focus({ preventScroll: true });
  }

  lose(text) {
    this.status = 'lost';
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
      this.tell('tip', 'Chessie sucht einen guten Zug …');
      try { uci = (await this.engine.search({ fen, movetime: 700 })).best; } catch { uci = null; }
      if (token !== this.token || this.status !== 'open' || this.chess.fen() !== fen) return;
    }
    if (!uci) { this.tell('tip', SAYINGS.dead, AFTER.tip); return; }
    this.arrows = [{ ...fromUci(uci), kind: 'rank1' }];
    this.mark();
    this.tell('tip', SAYINGS.arrow, AFTER.tip);
  }

  // ---------- Ende der Lektion ----------
  finish() {
    const index = this.lesson, lesson = this.here, done = this.done(index), last = index === LESSONS.length - 1;
    const open = lesson.steps.findIndex((step, i) => isTask(step) && !(this.solved[lesson.id] || []).includes(i));
    const onward = last ? { label: 'Gegen Chessie spielen', run: () => this.onPlay() } : { label: 'Nächste Lektion', run: () => this.open(index + 1) };
    sfx(done ? 'win' : 'tip');
    say(done ? [SAYINGS.done, lesson.learned] : SAYINGS.open, done ? AFTER.win : AFTER.tip);
    showResult($('noticeResult'), { kind: done ? 'win' : 'draw', title: done ? 'Geschafft!' : 'Fast!', word: `Lektion ${index + 1}: ${lesson.title}`, text: done ? lesson.learned : SAYINGS.open }, {
      image: this.pieceImage('w', lesson.piece || 'k'),
      // geschafft: eine Reihe Figuren tanzt, die der Lektion in der Mitte
      dancers: done ? danceRow(lesson.piece || 'k').map((type) => this.pieceImage('w', type)) : [],
      actions: done ? [onward, { label: 'Nochmals üben', run: () => this.open(index) }] : [{ label: 'Offene Aufgabe', run: () => this.open(index, open) }, onward],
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
    const task = isTask(step), solved = this.status === 'solved', lost = this.status === 'lost';
    $('lessonTitle').textContent = here.title;
    $('lessonStep').textContent = `Schritt ${this.step + 1} von ${total}`;
    $('lessonKind').hidden = !task;
    if ($('lessonText').textContent !== step.text) $('lessonText').textContent = step.text;
    $('lessonNotation').textContent = step.notation || '';
    $('lessonNotation').hidden = !step.notation;
    const ask = step.kind === 'find' && !solved ? step.ask[this.asked].say : '';
    $('lessonAsk').textContent = ask;
    $('lessonAsk').hidden = !ask;
    const result = $('lessonResult');
    result.className = `lesson-result ${this.message?.tone || ''}`;
    if (result.textContent !== (this.message?.text || '')) result.textContent = this.message?.text || '';
    this.drawChoices(solved);

    $('lessonBack').disabled = this.step === 0 && this.lesson === 0;
    $('lessonTip').hidden = !['find', 'stars', 'move', 'play'].includes(step.kind) || solved || lost;
    $('lessonTip').disabled = this.status === 'busy';
    $('lessonAgain').hidden = !(step.demo || lost || ((step.kind === 'stars' || step.kind === 'play') && this.count > 0));
    $('lessonAgain').textContent = step.demo ? 'Nochmals zeigen' : 'Von vorn';
    const next = $('lessonNext'), ready = !task || solved;
    next.textContent = ready ? (this.step + 1 < total ? 'Weiter' : 'Fertig') : 'Überspringen';
    next.classList.toggle('primary', ready);
    this.glow(ready);

    this.drawList();
    $('topPlayer').innerHTML = `<strong>Lektion ${this.lesson + 1} von ${LESSONS.length}</strong>`;
    const counts = {
      find: () => `Gefunden: ${this.asked} von ${step.ask.length}`,
      stars: () => `Sterne: ${step.stars.length - this.left.length} von ${step.stars.length} · Züge: ${this.count}`,
      play: () => `Züge: ${this.count} von höchstens ${step.limit}`,
    };
    $('bottomPlayer').innerHTML = `<strong>${counts[step.kind] ? counts[step.kind]() : task ? (solved ? 'Gelöst' : 'Du bist dran') : 'Schau zu'}</strong>`;
    const bar = $('evalBar'), part = Math.round(((this.step + (ready ? 1 : 0)) / total) * 100);
    bar.className = 'eval-bar progress';
    bar.firstElementChild.style.width = `${part}%`;
    bar.lastElementChild.textContent = '';
    bar.setAttribute('aria-label', `Lektion zu ${part} Prozent durchgearbeitet`);
  }

  // „Weiter“ leuchtet golden, sobald es weitergehen kann und die Stimme ausgeredet hat. Ein neuer Schritt oder eine
  // gelöste Aufgabe fängt von vorn an; „Nochmals hören“ löscht es nicht
  glow(ready) {
    const next = $('lessonNext'), key = `${this.token}|${ready}`;
    if (key === this.glowKey) return;
    this.glowKey = key;
    next.classList.remove('glow');
    if (ready) spoken().then(() => { if (key === this.glowKey) next.classList.add('glow'); });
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
    $('lessonCount').textContent = `${finished} von ${LESSONS.length} geschafft`;
    const focused = document.activeElement?.closest?.('#lessonList button')?.dataset.lesson;
    list.replaceChildren(...LESSONS.map((lesson, index) => {
      const item = document.createElement('li'), button = document.createElement('button');
      const done = this.done(index);
      button.type = 'button';
      button.dataset.lesson = index;
      button.className = [index === this.lesson && 'current', done && 'done'].filter(Boolean).join(' ');
      if (index === this.lesson) button.setAttribute('aria-current', 'step');
      button.innerHTML = `<span class="number">${index + 1}</span><span>${lesson.title}</span><span class="tick">${done ? '<span aria-label="geschafft">✓</span>' : ''}</span>`;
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
