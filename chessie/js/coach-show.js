// „Fehler erklären“ und der Rückblick auf dem Brett (Inhalt: coach.js): dieselbe Tafel neben dem Brett wie bei „Warum
// matt?“, dazu Knöpfe, mit denen es weitergeht. Ein Pfeil zeigt den Zug, eine durchscheinende Figur macht ihn vor.
import { Chess } from '../vendor/chess.js/chess.js';
import { WhyShow } from './why-show.js';
import { el } from './board.js';
import { glow } from './glow.js';
import { isEnglish, t, tr } from './lang.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const WALK_MS = 620;
// So lange nimmt ein Knopf nichts an, der eben an die Stelle eines anderen kam: Rasche Klicks auf dieselbe Stelle spielten sonst den Zug.
// Er ist währenddessen blass (why.css .is-new); klickt man weiter, beginnt die Zeit von vorn
const SWAP_MS = 450;
// am Handy
const SHORT = Object.fromEntries(Object.entries({ 'Nochmals versuchen': 'Nochmals', 'Selbst versuchen': 'Versuchen', 'Besseren Zug zeigen': 'Zeigen', Weiterspielen: 'Dabei bleiben', 'Bei deinem Zug bleiben': 'Dabei bleiben', 'Ab hier weiterspielen': 'Ab hier spielen', 'Diesen Zug spielen': 'Spielen', 'Zurück zur Partie': 'Zurück', 'Zurück zur neuen Partie': 'Zurück', 'Zur neuen Partie': 'Neue Partie', 'Nächsten Zug zeigen': 'Zeigen', 'Allein weiterspielen': 'Allein weiter' }).map((pair) => pair.map((text) => t(text))));
// so beginnt die Beschriftung aller Knöpfe zu einer Lektion
const LESSON = tr`Lektion „${'|'}“`.split('|')[0];
const shortOf = (label) => SHORT[label] || (label.startsWith(LESSON) ? t('Lektion') : label);

export class CoachShow extends WhyShow {
  constructor(options) {
    super(options);
    this.onStep = options.onStep;
    this.onNudge = options.onNudge;
    this.spoken = options.spoken;
    this.halt = 0;                                          // zählt die Tafeln (für glow.js)
    this.heard = false;                                     // der letzte Schritt ist fertig gezeigt und gesprochen
    this.row = make('div', 'coach-actions');
    this.strip.classList.add('coach-strip');
    this.strip.append(this.row);
    this.trying = false;                                    // zweiter Versuch: Die eigenen Figuren dürfen ziehen
    this.hint = '';                                         // Feld der Figur, um die es geht (Knopf „Hinweis“)
    this.rolling = false;                                   // eine Zugfolge läuft: Auf dem Brett steht eine vorübergehende Stellung
    // wer währenddessen selbst ziehen will, hat zuerst wieder die echte Stellung vor sich
    if (typeof document !== 'undefined') for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, ({ target }) => { if (this.trying && (type === 'keydown' || target.closest?.('svg.board'))) this.settle(); }, true);
  }

  // zeigt sie ihre eigene Stellung? Dann lässt app.js das Brett in Ruhe
  get holds() { return this.active && !this.trying; }

  // onStep (im Konstruktor): nach jedem Schritt, um die Leiste ins Bild zu holen
  // Pfeile zum Schritt, während das Brett frei ist (sonst zeichnet draw sie selbst)
  get arrows() { return (this.trying && this.why.steps[this.index].arrows) || []; }

  // eine laufende Zugfolge abbrechen: echte Stellung, alle Pfeile
  settle() { if (this.rolling) { this.run++; this.draw(Infinity); } }

  // actions: [{ label, run }] oder (Schritt) => Liste, der erste ist der Hauptknopf; onClose: Knopf „Schliessen“ (fehlt er,
  // geht es nur mit den actions weiter); trying: Das Brett bleibt zum Ziehen frei;
  // cancel: was Esc tut (sonst der letzte Knopf, ausser er ist firm); head(Schritt): Kopf der Tafel; also: Schritte, die ein Knopf danach zeigt (nur für die Höhe); keep: Höhe der vorigen Tafel behalten; again: gleich beim letzten Schritt, ohne Stimme (zurück aus einer Lektion); sign(Schritt): Schild am Feld { square, grade, mark } oder null
  begin(steps, { actions = [], onClose = null, trying = false, hint = '', cancel = null, head = this.heading, sign = () => null, also = [], keep = false, again = false } = {}) {
    this.stop();
    this.halt++;
    Object.assign(this, { actions, trying, hint, cancel, closing: onClose, heading: head, sign });
    this.why = { steps };
    this.strip.classList.toggle('single', steps.length < 2);
    this.strip.classList.toggle('trying', trying);
    this.strip.classList.toggle('still', steps.length < 2 && !steps[0].move);
    this.strip.hidden = false;
    this.layout.classList.add('is-why');
    this.reserve([...steps, ...also], keep);
    this.mute = again;
    this.play(again ? steps.length - 1 : 0, !again);
    this.focus('.coach-actions button');
  }

  play(index, auto) {
    const { steps } = this.why, actions = [...(typeof this.actions === 'function' ? this.actions(steps[index]) : this.actions), ...(this.closing ? [{ label: t('Schliessen'), run: () => this.close() }] : [])];
    const held = [...this.row.children].indexOf(document.activeElement);
    this.firm = Boolean(actions.at(-1)?.firm);
    const before = [...this.row.children].map((one) => one.getAttribute('aria-label'));
    let ready = before.length ? performance.now() + SWAP_MS : 0;
    this.row.replaceChildren(...actions.map(({ label, run }, i) => {
      const button = make('button', i ? '' : 'primary');
      // am Handy hoch stehen alle Knöpfe in einer Zeile, dort mit kurzen Wörtern (why.css)
      button.append(make('span', 'long', label), make('span', 'short', shortOf(label)));
      button.setAttribute('aria-label', label);
      button.type = 'button';
      const swapped = before.length > 0 && before[i] !== label;
      button.classList.toggle('is-new', swapped);
      button.onclick = () => {
        if (!this.active) return;
        if (!swapped || performance.now() > ready) { run(); return; }
        ready = performance.now() + SWAP_MS;
        button.classList.remove('is-new');
        void button.offsetWidth;                            // sonst beginnt das Blasse nicht von vorn
        button.classList.add('is-new');
      };
      return button;
    }));
    this.row.hidden = !actions.length;
    if (held >= 0) (this.row.children[held] || this.row.firstElementChild)?.focus({ preventScroll: true });
    this.heard = false;
    const run = super.play(index, auto), turn = this.run, done = run.then(() => this.spoken());
    done.then(() => { if (turn === this.run && index === steps.length - 1) this.heard = true; });
    // wartet das Brett auf einen Knopf, leuchtet der Hauptknopf, sobald fertig gezeigt und erklärt ist
    glow('coach', !this.trying && this.decides ? this.row.firstElementChild : null, { key: `${this.halt}|${index}`, after: done });
    this.onStep();                                          // die Leiste ist je Schritt verschieden hoch
    return run;
  }

  // geht es nur mit den Knöpfen weiter? Sonst blättert ein Klick aufs Brett oder schliesst den Rückblick
  get decides() {
    const { steps } = this.why, last = this.index === steps.length - 1;
    return last ? !this.closing : Boolean(steps[this.index].wait);
  }

  // Klick aufs Brett: weiter; am Ende schliesst er einen Rückblick. Entscheiden die Knöpfe, dann leuchten sie kurz auf,
  // damit niemand vergeblich zu ziehen versucht
  tap() {
    if (this.decides) this.nudge();
    else if (this.closing && this.index === this.why.steps.length - 1) this.close();
    else this.go(1);
  }

  nudge() {
    this.row.classList.remove('nudge');
    void this.row.offsetWidth;                              // sonst beginnt die Bewegung nicht von vorn
    this.row.classList.add('nudge');
    this.onNudge();
  }

  // Knopf „Besseren Zug zeigen“ im Rückblick: weiter, und danach läuft er von selbst
  next() { this.play(this.index + 1, true); }

  // Esc: Schliessen, sonst der letzte Knopf („Nein, danke“). Spielt der den Zug endgültig (firm), entscheidet nur ein Druck darauf
  escape() {
    if (this.closing) this.close();
    else if (this.cancel) this.cancel();
    else if (this.firm) this.nudge();
    else [...this.row.children].at(-1)?.click();
  }

  close() { if (this.closing && this.stop()) this.closing(); }

  // man greift selbst zu einer Figur: Die durchscheinende stört dann nur
  rest() { if (this.trying) { this.run++; this.over?.replaceChildren(); this.lift(); } }

  // Figur blass stellen, solange eine durchscheinende für sie zieht (sonst stünde sie zweimal da); lift: alles wieder wie es steht
  leave(square) {
    const piece = this.board().layers.pieces.querySelector(`.piece:not(.ghost)[data-square="${square}"]`);
    piece?.classList.add('is-away');
    (this.gone ||= []).push(piece);
  }

  lift() {
    for (const piece of this.gone || []) piece?.classList.remove('is-away');
    this.stand?.remove();
    this.gone = [];
    this.stand = null;
  }

  clear() { super.clear(); this.lift(); }

  // Ende einer Zugfolge: ein Kreuz auf dem Feld, wo die Figur fällt. Dort steht sie in der echten Stellung oft noch nicht (oder eine
  // andere): Dann erscheint sie durchscheinend unter dem Kreuz
  fall({ fen, line }) {
    const chess = new Chess(fen), board = this.board(), here = chess.get(line.cross);
    for (const uci of line.moves.slice(0, -1)) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const victim = chess.get(line.cross);
    if (victim && (victim.type !== here?.type || victim.color !== here?.color)) {
      this.leave(line.cross);
      this.stand = board.image(line.cross, victim, board.layers.pieces);
      this.stand.classList.add('ghost', 'why-stand');
      delete this.stand.dataset.square;
      if (this.stand.unit) this.stand.unit.busy = true;
    }
    this.cross(line.cross);
  }

  stop() { this.trying = this.rolling = false; this.hint = ''; glow('coach', null); return super.stop(); }

  // done: Ist eine Figur gefangen, so viele ihrer Fluchtfelder sind schon durchgestrichen (Infinity: ohne Bewegung alle zugleich)
  draw(done = 0) {
    const board = this.board(), now = this.why.steps[this.index], rolled = this.rolling, arrows = now.line && !done ? [] : now.arrows;
    this.rolling = false;
    this.open(board);
    // die Figur, die niemand deckt, im Rahmen; ist sie gedeckt, eine gestrichelte Linie von dem, der sie deckt
    if (now.aim) this.fill(now.aim, 'why-from aim', 5);
    if (this.trying) {
      if (rolled) this.place(now);
      if (now.line && done) this.fall(now);
      if (now.line && !board.selected) board.setArrows(arrows);
      return;
    }
    if (now.guard) this.beam(now.guard, now.move.to, 'guard');
    const trap = done && now.trap, step = trap ? { fen: trap.fen, last: trap.last, arrows: [] } : { ...now, arrows };
    this.place(step);
    if (now.line && done) this.fall(now);
    board.setHint([]);
    board.setArrows(step.arrows);
    if (trap) this.cage(trap, done);
    const sign = !trap && this.sign(now);
    // fällt am Ende die gezogene Figur selbst, steht auf ihrem Feld schon das Kreuz; das Urteil steht oben in der Tafel
    if (sign && !(now.line && done && now.line.cross === sign.square)) this.badge(sign);
  }

  place({ fen, last }) {
    const board = this.board();
    if (board.shownFen === fen) return;
    const chess = new Chess(fen);
    board.setPosition(chess.board(), { last, check: chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null });
    board.shownFen = fen;
  }

  // Zugfolge vorspielen: Zug um Zug auf einer vorübergehenden Stellung, jeder hinterlässt seinen nummerierten Pfeil. Am Ende
  // zerstiebt die Figur, um die es geht, und danach steht wieder die echte Stellung da
  async roll({ fen, last: played, line, arrows }, alive) {
    const board = this.board(), chess = new Chess(fen);
    this.rolling = true;
    this.over.replaceChildren();
    this.lift();
    for (const [i, uci] of line.moves.entries()) {
      const from = uci.slice(0, 2), to = uci.slice(2, 4), last = i === line.moves.length - 1;
      board.setArrows(arrows.slice(0, i + 1).map((arrow, k) => ({ ...arrow, faded: k < i - 2 })));
      this.leave(from);
      const ghost = await this.glide({ from, to }, chess.get(from));
      ghost.remove();
      if (!alive()) return;
      const move = chess.move({ from, to, promotion: uci[4] });
      // gelb bleibt der wirklich gespielte Zug: Hier wird nur vorgespielt
      this.place({ fen: chess.fen(), last: played });
      if (move.captured) board.burst(to);
      // das Kreuz kommt erst mit der echten Stellung: Hier träfe es die Figur, die geschlagen hat
      await sleep(last ? 1300 : 280);
      if (!alive()) return;
    }
    this.draw(Infinity);
  }

  // Kein sicheres Feld mehr: die Figur im Rahmen, jedes Fluchtfeld mit Kreuz und dem Strahl dessen, der es bewacht
  cage({ square, tries }, done) {
    const tones = new Map([...new Set(tries.map(({ by }) => by))].map((by, i) => [by, `t${i % 4}`])), shut = tries.slice(0, done);
    this.fill(square, 'why-from check', 4);
    for (const { square: to, by } of shut) { this.fill(to, `why-shut ${tones.get(by)}`); this.beam(by, to, tones.get(by)); }
    for (const { square: to } of shut) this.cross(to);
  }

  // die durchscheinende Figur macht den Zug zweimal vor; schlägt sie, stiebt es
  async perform(step, alive) {
    const { move, fen, trap } = step;
    if (step.line) { await this.roll(step, alive); return; }
    if (move) await this.walk(move, fen, trap && !this.trying ? 1 : 2, alive);
    if (!trap || this.trying) return;
    // die ersten sechs Felder einzeln, der Rest zusammen
    for (let i = 0; i <= Math.min(6, trap.tries.length); i++) { if (!alive()) return; this.draw(i === 6 ? Infinity : i || 0.5); await sleep(i ? 400 : 700); }
  }

  // eine durchscheinende Figur geht von from nach to und bleibt dort stehen
  async glide({ from, to }, piece) {
    const board = this.board(), [x1, y1] = board.xy(from), [x2, y2] = board.xy(to), dx = x1 - x2, dy = y1 - y2, ghost = board.image(to, piece, null);
    ghost.classList.add('why-ghost');
    if (ghost.unit) ghost.unit.busy = true;
    this.over.append(ghost);
    ghost.animate?.([{ transform: `translate(${dx}px, ${dy}px)`, opacity: 0.25 }, { transform: `translate(${dx / 2}px, ${dy / 2 - 34}px)`, opacity: 0.9 }, { transform: 'translate(0px, 0px)', opacity: 0.9 }], { duration: WALK_MS, easing: 'ease-in-out' });
    await sleep(WALK_MS);
    return ghost;
  }

  async walk(move, fen, rounds, alive) {
    const chess = new Chess(fen), board = this.board();
    for (let round = 0; round < rounds; round++) {
      this.leave(move.from);
      const ghost = await this.glide(move, chess.get(move.from));
      if (!alive()) return;
      if (chess.get(move.to)) board.burst(move.to);
      await sleep(round ? 200 : 700);
      if (!alive()) return;
      ghost.remove();
      this.lift();
    }
  }
}

function make(name, className, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
