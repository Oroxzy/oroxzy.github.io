// „Fehler erklären“ und der Rückblick auf dem Brett (Inhalt: coach.js): dieselbe Leiste unter dem Brett wie bei „Warum
// matt?“, dazu Knöpfe, mit denen es weitergeht. Ein Pfeil zeigt den Zug, eine durchscheinende Figur macht ihn vor.
import { Chess } from '../vendor/chess.js/chess.js';
import { WhyShow } from './why-show.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const WALK_MS = 620;

export class CoachShow extends WhyShow {
  constructor(options) {
    super(options);
    this.onStep = options.onStep;
    this.onNudge = options.onNudge;
    this.row = make('div', 'coach-actions');
    this.strip.classList.add('coach-strip');
    this.strip.append(this.row);
    this.trying = false;                                    // zweiter Versuch: Die eigenen Figuren dürfen ziehen
    this.hint = '';                                         // Feld der Figur, um die es geht (Knopf „Hinweis“)
  }

  // zeigt sie ihre eigene Stellung? Dann lässt app.js das Brett in Ruhe
  get holds() { return this.active && !this.trying; }

  // onStep (im Konstruktor): nach jedem Schritt, um die Leiste ins Bild zu holen
  // Pfeile zum Schritt, während das Brett frei ist (sonst zeichnet draw sie selbst)
  get arrows() { return (this.trying && this.why.steps[this.index].arrows) || []; }

  // actions: [{ label, run }] oder (Schritt) => Liste, der erste ist der Hauptknopf; onClose: Knopf „Schliessen“ (fehlt er,
  // geht es nur mit den actions weiter); trying: Das Brett bleibt zum Ziehen frei
  begin(steps, { actions = [], onClose = null, trying = false, hint = '' } = {}) {
    this.stop();
    Object.assign(this, { actions, trying, hint, closing: onClose });
    this.why = { steps };
    this.strip.classList.toggle('single', steps.length < 2);
    this.strip.classList.toggle('trying', trying);
    this.strip.classList.toggle('still', steps.length < 2 && !steps[0].move);
    this.strip.hidden = false;
    this.strip.parentElement.classList.add('is-why');
    this.play(0, true);
  }

  play(index, auto) {
    const { steps } = this.why, actions = [...(typeof this.actions === 'function' ? this.actions(steps[index]) : this.actions), ...(this.closing ? [{ label: 'Schliessen', run: () => this.close() }] : [])];
    this.row.replaceChildren(...actions.map(({ label, run }, i) => {
      const button = make('button', i ? '' : 'primary', label);
      button.type = 'button';
      button.onclick = run;
      return button;
    }));
    this.row.hidden = !actions.length;
    const run = super.play(index, auto);
    this.onStep();                                          // die Leiste ist je Schritt verschieden hoch
    return run;
  }

  // Klick aufs Brett: weiter; am Ende schliesst er einen Rückblick. Entscheiden die Knöpfe, dann leuchten sie kurz auf,
  // damit niemand vergeblich zu ziehen versucht
  tap() {
    const { steps } = this.why, last = this.index === steps.length - 1;
    if (!last && !steps[this.index].wait) this.go(1);
    else if (last && this.closing) this.close();
    else {
      this.row.classList.remove('nudge');
      void this.row.offsetWidth;                            // sonst beginnt die Bewegung nicht von vorn
      this.row.classList.add('nudge');
      this.onNudge();
    }
  }

  // Knopf „Besseren Zug zeigen“ im Rückblick: weiter, und danach läuft er von selbst
  next() { this.play(this.index + 1, true); }

  close() { if (this.closing && this.stop()) this.closing(); }

  // man greift selbst zu einer Figur: Die durchscheinende stört dann nur
  rest() { if (this.trying) { this.run++; this.over?.replaceChildren(); } }

  stop() { this.trying = false; this.hint = ''; return super.stop(); }

  draw() {
    this.open(this.board());
    if (this.trying) return;
    const board = this.board(), step = this.why.steps[this.index];
    if (board.shownFen !== step.fen) {
      const chess = new Chess(step.fen);
      board.setPosition(chess.board(), { last: step.last, check: chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null });
      board.shownFen = step.fen;
    }
    board.setHint([]);
    board.setArrows(step.arrows);
  }

  // die durchscheinende Figur macht den Zug zweimal vor; schlägt sie, stiebt es
  async perform({ move, fen }, alive) {
    if (!move) return;
    const chess = new Chess(fen), board = this.board(), [x1, y1] = board.xy(move.from), [x2, y2] = board.xy(move.to), dx = x1 - x2, dy = y1 - y2;
    for (let round = 0; round < 2; round++) {
      const ghost = board.image(move.to, chess.get(move.from), null);
      ghost.classList.add('why-ghost');
      if (ghost.unit) ghost.unit.busy = true;
      this.over.append(ghost);
      ghost.animate?.([{ transform: `translate(${dx}px, ${dy}px)`, opacity: 0.25 }, { transform: `translate(${dx / 2}px, ${dy / 2 - 34}px)`, opacity: 0.9 }, { transform: 'translate(0px, 0px)', opacity: 0.9 }], { duration: WALK_MS, easing: 'ease-in-out' });
      await sleep(WALK_MS);
      if (!alive()) return;
      if (chess.get(move.to)) board.burst(move.to);
      await sleep(round ? 200 : 700);
      ghost.remove();
      if (!alive()) return;
    }
  }
}

function make(name, className, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
