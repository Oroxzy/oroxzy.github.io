// Gedächtnis zu relations.js („Angriff und Deckung zeigen“): Nach jedem Zug wird einmal für alle Figuren gerechnet, danach ist beim
// Drüberfahren alles schon da. Eine Stellung mit vielen Figuren braucht zusammen rund 150 ms; am Stück ruckelte der Zug, darum immer nur ein
// paar Millisekunden aufs Mal, und solange eine Figur unterwegs ist (busy) gar nicht. Kommt die Maus schneller, wird nur diese Figur sofort
// gerechnet. Die letzten Stellungen bleiben gemerkt: Zurück und Vor (↶ ↷) rechnen nichts neu.
// Rein, ohne DOM; geprüft in tests-relations.js
import { relations, landing } from './relations.js';

export const KEPT = 12;      // so viele Stellungen bleiben gemerkt
const SLICE_MS = 6;          // so lange am Stück, dann ist der Browser wieder dran
const PAUSE_MS = 12, BUSY_MS = 60;

export class RelationMemo {
  // chess: () => die Stellung; busy: () => gerade nicht rechnen (ein Zug läuft); later, clock: für die Tests
  constructor({ chess, busy = () => false, later = (run, wait) => setTimeout(run, wait), cancel = (id) => clearTimeout(id), clock = () => performance.now() }) {
    Object.assign(this, { chess, busy, later, cancel, clock });
    this.kept = new Map();      // Stellung (key) → { pieces: Feld → Ergebnis, lands: „vonnach“ → Ergebnis }
    this.queue = [];
    this.timer = 0;
  }

  // Die FEN sagt fast alles; nur ob die Partie durch dreimalige Wiederholung zu Ende ist (dann zieht niemand mehr), hängt an der Zugfolge
  get key() { const chess = this.chess(); return chess.fen() + (chess.isThreefoldRepetition() ? ' 3×' : ''); }
  // was zu dieser Stellung schon gerechnet ist; die zuletzt gebrauchte steht zuhinterst, die älteste fällt weg
  get here() {
    const { key } = this, found = this.kept.get(key) || { pieces: new Map(), lands: new Map() };
    this.kept.delete(key);
    this.kept.set(key, found);
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value);
    return found;
  }

  piece(square, { pieces } = this.here) {
    if (!pieces.has(square)) pieces.set(square, relations(this.chess(), square));
    return pieces.get(square);
  }
  landing(from, to, { lands } = this.here) {
    const way = from + to;
    if (!lands.has(way)) lands.set(way, landing(this.chess(), from, to));
    return lands.get(way);
  }

  // neue Stellung: alle Figuren im Voraus, in kleinen Stücken
  warm() {
    this.stop();
    const { pieces } = this.here;
    this.queue = this.chess().board().flat().filter((one) => one && !pieces.has(one.square)).map(({ square }) => (now) => this.piece(square, now));
    this.next();
  }
  // eine Figur ist gewählt: ihre Zielfelder kommen zuerst dran
  aim(square) {
    const now = this.here, info = this.piece(square, now);
    if (!info?.turn) return;
    const goals = [...info.moves, ...info.takes.map(({ to }) => to)].filter((to) => !now.lands.has(square + to));
    this.queue.unshift(...goals.map((to) => (at) => this.landing(square, to, at)));
    if (!this.timer) this.next();
  }
  next(wait = PAUSE_MS) {
    this.timer = this.queue.length ? this.later(() => {
      this.timer = 0;
      if (this.busy()) return this.next(BUSY_MS);
      const now = this.here, until = this.clock() + SLICE_MS;
      while (this.queue.length && this.clock() < until) this.queue.shift()(now);
      this.next();
    }, wait) : 0;
  }
  stop() { this.cancel(this.timer); this.timer = 0; this.queue = []; }
}
