// Auflösung auf dem Brett (Inhalt: why.js): Schritt für Schritt versucht ein durchscheinender König zu fliehen, ein Strahl
// zeigt, welche Figur das Feld bewacht, und es bekommt ein Kreuz. Unter dem Brett steht der Satz dazu, mit Knöpfen zum
// Blättern. Läuft von selbst, bis jemand blättert oder aufs Brett klickt. Ohne Bewegung (calm) erscheint alles sofort.
import { el, calm } from './board.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TONES = 4;                                            // so viele Farben für Wächter (why.css .t0 … .t3)

export class WhyShow {
  // strip: leeres Element unter dem Brett; board(): das sichtbare Brett; speak(texte), speaking(): Stimme;
  // onClose(): Knopf „Schliessen“
  constructor({ strip, board, speak, speaking, onClose }) {
    Object.assign(this, { strip, board, speak, speaking, onClose });
    this.why = null;
    this.run = 0;                                           // jede neue Vorführung macht die vorige ungültig
    strip.innerHTML = '<p class="why-text" aria-live="polite"><strong></strong> <span></span></p><div class="why-buttons"><button type="button" data-why="-1" aria-label="Schritt zurück" title="Schritt zurück">‹</button><span class="why-count"></span><button type="button" data-why="1" aria-label="Schritt weiter" title="Schritt weiter">›</button><button type="button" data-why="0">Schliessen</button></div>';
    strip.onclick = (event) => { const step = event.target.closest('button')?.dataset.why; if (step) { if (step === '0') this.close(); else this.go(Number(step)); } };
    strip.onkeydown = (event) => { if (event.key === 'Escape') this.close(); };
  }

  get active() { return Boolean(this.why); }

  start(why, color) {
    this.stop();
    this.why = why;
    this.color = color;                                     // Farbe des Königs, um den es geht
    // jeder Wächter behält seine Farbe
    this.tones = new Map([...new Set(why.steps.flatMap(({ tries }) => tries.map(({ by }) => by)))].map((square, i) => [square, `t${i % TONES}`]));
    this.strip.hidden = false;
    this.strip.parentElement.classList.add('is-why');
    this.play(0, true);
  }

  // index: Schritt; auto: danach von selbst weiter
  async play(index, auto) {
    const run = ++this.run, steps = this.why.steps, step = steps[index];
    this.index = index;
    const [title, text] = this.strip.querySelectorAll('.why-text > *');
    title.textContent = step.title;
    text.textContent = step.text;
    this.strip.querySelector('.why-count').textContent = `${index + 1} / ${steps.length}`;
    this.strip.querySelector('[data-why="-1"]').disabled = !index;
    const next = this.strip.querySelector('[data-why="1"]'), last = index === steps.length - 1;
    next.textContent = last ? '↻' : '›';
    next.title = last ? 'Nochmals von vorn' : 'Schritt weiter';
    next.setAttribute('aria-label', next.title);
    const alive = () => run === this.run;
    const since = performance.now();
    this.speak(step.say);
    this.draw(calm() ? Infinity : 0);
    if (!calm()) { await this.perform(step, alive); if (!alive()) return; }
    if (!auto || last || step.wait) return;                 // wait: Hier entscheidet ein Knopf, ob es weitergeht
    // lang genug zum Lesen, und die Stimme ausreden lassen
    await sleep(Math.max(700, 1300 + step.text.length * 34 - (performance.now() - since)));
    while (alive() && this.speaking()) await sleep(80);
    if (alive()) this.play(index + 1, true);
  }

  // was sich in einem Schritt bewegt: Der König versucht ein Feld nach dem anderen
  async perform({ tries }, alive) {
    for (let i = 0; i < tries.length; i++) { await this.flee(tries[i], tries.length > 3 ? 0.7 : 1, alive); if (!alive()) return; this.draw(i + 1); }
  }

  go(by) {
    if (!this.why) return;
    const last = this.index === this.why.steps.length - 1;
    if (by > 0 && last) this.play(0, true);
    else this.play(Math.max(0, this.index + by), false);
  }

  close() { if (this.stop()) this.onClose(); }

  stop() {
    if (!this.why) return false;
    this.why = null;
    this.run++;
    this.clear();
    this.strip.hidden = true;
    this.strip.parentElement.classList.remove('is-why');
    return true;
  }

  clear() { for (const layer of this.layers || []) layer.remove(); this.layers = null; this.drawn = null; }

  // Brett gedreht oder Grafik gewechselt: den Schritt fertig neu zeichnen
  redraw() { if (this.why && (this.drawn !== this.board() || this.flipped !== this.board().flipped)) this.play(this.index, false); }

  // frische Ebenen unter und über den Figuren
  open(board) {
    this.clear();
    this.drawn = board;
    this.flipped = board.flipped;
    this.under = el('g', { class: 'layer-why under' });
    this.over = el('g', { class: 'layer-why over' });
    board.svg.insertBefore(this.under, board.layers.pieces);
    board.svg.insertBefore(this.over, board.layers.drag);
    this.layers = [this.under, this.over];
  }

  // alles bis zum jetzigen Schritt; done: so viele seiner Fluchtfelder sind schon durchgestrichen
  draw(done) {
    const board = this.board();
    this.open(board);
    const fill = (square, cls) => { const [x, y] = board.xy(square); el('rect', { x, y, width: 100, height: 100, class: cls }, this.under); };
    const { king, steps, kind } = this.why, final = this.index === steps.length - 1;
    if (kind === 'mate') fill(king, 'why-king');
    const crosses = [];
    steps.slice(0, this.index + 1).forEach((step, i) => {
      const now = i === this.index, tries = now ? step.tries.slice(0, done) : step.tries;
      for (const square of step.own) if (now || final) fill(square, 'why-own');
      for (const square of step.gap) if (now) fill(square, 'why-gap');
      for (const from of step.from) if (now) fill(from, `why-from ${this.tones.get(from) || 'check'}`);
      for (const from of step.check) if (now || !i) this.beam(from, king, `check${now || final ? '' : ' faded'}`);
      for (const { square, by } of tries) {
        fill(square, `why-shut ${this.tones.get(by)}`);
        this.beam(by, square, `${this.tones.get(by)}${now || final ? '' : ' faded'}`);
        crosses.push(square);
      }
    });
    // Kreuze zuoberst
    for (const square of new Set(crosses)) this.cross(square);
  }

  // Strahl von der Figur zum Feld; der Springer geht ums Eck
  beam(from, to, cls) {
    const board = this.board(), centre = (square) => board.xy(square).map((v) => v + 50);
    const [x1, y1] = centre(from), [x2, y2] = centre(to), dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    const corner = dx && dy && dx !== dy ? [dx > dy ? [x2, y1] : [x1, y2]] : [];
    const points = [[x1, y1], ...corner, [x2, y2]].map((p) => p.join(',')).join(' ');
    for (const part of ['edge', 'core']) el('polyline', { points, class: `why-beam ${part} ${cls}` }, this.over);
  }

  cross(square) {
    const [x, y] = this.board().xy(square), d = `M${x + 30},${y + 30}l40,40m0,-40l-40,40`;
    for (const part of ['edge', 'core']) el('path', { d, class: `why-cross ${part}` }, this.over);
  }

  // Der König versucht es: Er hüpft auf das Feld, der Strahl des Wächters trifft ihn, er verschwindet
  async flee({ square, by }, pace, alive) {
    const board = this.board(), [x1, y1] = board.xy(this.why.king), [x2, y2] = board.xy(square);
    const ghost = board.image(square, { color: this.color, type: 'k' }, null);
    ghost.classList.add('why-ghost');
    if (ghost.unit) ghost.unit.busy = true;
    this.over.append(ghost);
    const dx = x1 - x2, dy = y1 - y2;
    if (typeof ghost.animate === 'function') ghost.animate([{ transform: `translate(${dx}px, ${dy}px)`, opacity: 0.2 }, { transform: `translate(${dx / 2}px, ${dy / 2 - 34}px)`, opacity: 0.9 }, { transform: 'translate(0px, 0px)', opacity: 0.9 }], { duration: 340 * pace, easing: 'ease-in-out' });
    await sleep(430 * pace);
    if (!alive()) return;
    this.beam(by, square, `${this.tones.get(by)} shot`);
    board.burst(square);
    ghost.classList.add('is-hit');
    await sleep(330 * pace);
  }
}
