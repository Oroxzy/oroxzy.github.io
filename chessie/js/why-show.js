// Auflösung auf dem Brett (Inhalt: why.js): Schritt für Schritt versucht ein durchscheinender König zu fliehen, ein Strahl
// zeigt, welche Figur das Feld bewacht, und es bekommt ein Kreuz. Unter dem Brett steht der Satz dazu, mit Knöpfen zum
// Blättern. Läuft von selbst, bis jemand blättert oder aufs Brett klickt. Ohne Bewegung (calm) erscheint alles sofort.
import { el, calm } from './board.js';
import { PIECE, VALUE } from './judge.js';
import { isEnglish, t, tr } from './lang.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TONES = 4;                                            // so viele Farben für Wächter (why.css .t0 … .t3)

// Stern für „Bester Zug“ aus Punkten wie die Figuren (1 Punkt = 2 Einheiten): k Rand, o hell, g Gold, d Schatten
const STAR = ['.....kk.....', '....kook....', '....kogk....', 'kkkkkogkkkkk', 'kooooggggggk', '.kogggggggk.', '..kggggggk..', '..kggggggk..', '.kggggggddk.', '.kggdkkdgdk.', '.kdkk..kkdk.', '..k......k..'];

const MANY = isEnglish() ? { q: 'queens', r: 'rooks', b: 'bishops', n: 'knights', p: 'pawns' } : { q: 'Damen', r: 'Türme', b: 'Läufer', n: 'Springer', p: 'Bauern' };

// kam die letzte Eingabe von der Tastatur?
let keyed = false;
if (typeof document !== 'undefined') for (const type of ['keydown', 'pointerdown']) document.addEventListener(type, () => { keyed = type === 'keydown'; }, true);

// Wo das Urteil an der oberen Kante eines Felds steht (Mitte in Brettmass, der bessere Platz zuerst): im Rücken der Figur, denn vorne sind
// Gesicht, Speer und Zepter. Am Brettrand rückte es dort über den Kopf; dann kommt es nach vorn, ausser beim Springer, der hinten nur Rücken hat
export function signCorners(x, face, type) {
  const left = Math.max(x + 7, 28), right = Math.min(x + 93, 772), edge = type !== 'n' && ((face > 0 && x === 0) || (face < 0 && x === 700));
  return face > 0 !== edge ? [left, right] : [right, left];
}

// Zeichenmittel auf dem Brett: Felder einfärben oder einrahmen, Strahl vom Wächter, Kreuz. Auch einzeln zu brauchen (app.js: „Das geht nicht“)
export class Marks {
  constructor(board) { this.board = board; }

  clear() { for (const layer of this.layers || []) layer.remove(); this.layers = null; this.drawn = null; }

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

  // Feld einfärben oder (mit Rand) einrahmen
  fill(square, cls, rim = 0) { const [x, y] = this.board().xy(square); el('rect', { x: x + rim, y: y + rim, width: 100 - 2 * rim, height: 100 - 2 * rim, class: cls }, this.under); }

  // Strahl von der Figur zum Feld; der Springer geht ums Eck
  beam(from, to, cls) {
    const board = this.board(), centre = (square) => board.xy(square).map((v) => v + 50);
    const [x1, y1] = centre(from), [x2, y2] = centre(to), dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    const corner = dx && dy && dx !== dy ? [dx > dy ? [x2, y1] : [x1, y2]] : [];
    const points = [[x1, y1], ...corner, [x2, y2]].map((p) => p.join(',')).join(' ');
    for (const part of ['edge', 'core']) el('polyline', { points, class: `why-beam ${part} ${cls}` }, this.over);
  }

  cross(square, faded = false) {
    const [x, y] = this.board().xy(square), d = `M${x + 30},${y + 30}l40,40m0,-40l-40,40`;
    for (const part of ['edge', 'core']) el('path', { d, class: `why-cross ${part}${faded ? ' faded' : ''}` }, this.over);
  }

  // Urteil als kleines Schild an einer oberen Ecke des Zielfelds (signCorners); steht dort die Nummer eines Pfeils oder kommt dort ein kurzer
  // Pfeil an, an der anderen. Jede Stufe hat eine eigene Form
  badge({ square, grade, mark }) {
    const board = this.board(), [x, y] = board.xy(square), cy = y < 50 ? y + 88 : y + 8, R = 22;
    const numbers = [...board.layers.arrows.querySelectorAll('.arrow-number rect')].map((box) => [Number(box.getAttribute('x')) + 19, Number(box.getAttribute('y')) + 19]);
    const unit = board.layers.pieces.querySelector(`.piece:not(.ghost)[data-square="${square}"]`)?.unit, sides = signCorners(x, unit?.face || 0, unit?.piece.type);
    // ein Pfeil über ein einziges Feld verschwände ganz unter dem Schild
    const short = board.arrows.filter((arrow) => arrow.to === square).map(({ from }) => board.xy(from)).filter(([fx, fy]) => Math.max(Math.abs(fx - x), Math.abs(fy - y)) === 100).map(([fx, fy]) => [(fx + x) / 2 + 50, (fy + y) / 2 + 50]);
    const room = (side) => Math.min(50, ...[...numbers, ...short].map(([nx, ny]) => Math.hypot(nx - side, ny - cy)));
    const cx = room(sides[1]) > room(sides[0]) ? sides[1] : sides[0];
    const ring = (n, a, b = a, turn = 0) => [...Array(n)].map((_, i) => { const w = turn + (i * 2 * Math.PI) / n, r = i % 2 ? b : a; return `${(cx + r * Math.sin(w)).toFixed(1)},${(cy - r * Math.cos(w)).toFixed(1)}`; }).join(' ');
    const points = { blunder: ring(4, R * 1.25, R * 1.25, Math.PI / 4), mistake: ring(8, R * 1.05, R * 1.05, Math.PI / 8), missed: ring(4, R * 1.15), found: ring(12, R * 1.15, R * 0.85) }[grade];
    if (!points && grade !== 'best') return;
    const group = el('g', { class: `verdict-sign ${grade}` }, this.over);
    if (grade === 'best') {
      const left = cx - 1.5 * STAR[0].length, top = cy - 1.5 * STAR.length;
      for (const tone of 'kogd') el('path', { class: tone, d: STAR.flatMap((row, j) => [...row].map((one, i) => (one === tone ? `M${left + 3 * i} ${top + 3 * j}h3v3h-3z` : ''))).join('') }, group);
      return;
    }
    el('polygon', { points }, group);
    // Chance verpasst: leerer Stern, gezeichnet statt geschrieben, damit er auf jedem Gerät gleich aussieht
    if (grade === 'missed') el('polygon', { class: 'hollow', points: ring(10, 13, 5.5) }, group);
    else el('text', { x: cx, y: cy + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, group).textContent = mark;
  }
}

export class WhyShow extends Marks {
  // strip: leeres Element in .explain-slot; board(): das sichtbare Brett; speak(texte), speaking(): Stimme;
  // onClose(): Knopf „Schliessen“; back(): wohin der Fokus geht, wenn die Tafel unter der Tastatur verschwindet
  // pieceImage(farbe, art): Bild einer Figur; lesson(): öffnet die Lektion über den Wert der Figuren, null: schon gemacht
  constructor({ strip, board, speak, speaking, voiced = () => true, onClose, pieceImage, lesson = () => null, back = () => {} }) {
    super(board);
    Object.assign(this, { strip, speak, speaking, voiced, onClose, pieceImage, lesson, back });
    this.why = null;
    this.run = 0;                                           // jede neue Vorführung macht die vorige ungültig
    const words = { again: t('Nochmals hören'), back: t('Schritt zurück'), on: t('Schritt weiter'), close: t('Schliessen') };
    strip.innerHTML = `<p class="why-head"></p><p class="why-text" aria-live="polite"><strong></strong> <span></span> <span class="scales"></span> <small></small></p><div class="why-buttons"><button type="button" data-why="say" aria-label="${words.again}" title="${words.again}"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 7h3l4-4v14l-4-4H3z" fill="currentColor"/><path d="M13 7q2 3 0 6M15.5 4.5q4 5.5 0 11" fill="none" stroke="currentColor" stroke-width="2"/></svg></button><button type="button" data-why="-1" aria-label="${words.back}" title="${words.back}">‹</button><span class="why-count"></span><button type="button" data-why="1" aria-label="${words.on}" title="${words.on}">›</button><button type="button" data-why="0" aria-label="${words.close}" title="${words.close}"><span class="long">${words.close}</span><span class="short">✕</span></button></div>`;
    strip.onclick = (event) => { const step = event.target.closest('button')?.dataset.why; if (step) { if (step === '0') this.close(); else if (step === 'say') this.speak(this.why.steps[this.index].say); else this.go(Number(step)); } };
  }

  get active() { return Boolean(this.why); }

  start(why, color) {
    this.stop();
    this.why = why;
    this.color = color;                                     // Farbe des Königs, um den es geht
    // jeder Wächter behält seine Farbe
    this.tones = new Map([...new Set(why.steps.flatMap(({ tries }) => tries.map(({ by }) => by)))].map((square, i) => [square, `t${i % TONES}`]));
    this.strip.hidden = false;
    this.layout.classList.add('is-why');
    this.play(0, true);
    this.focus('[data-why="1"]');
  }

  get layout() { return this.strip.closest('.chess-layout'); }

  // Wer mit der Tastatur spielt, landet auf dem Hauptknopf; sonst bleibt der Fokus, wo er war
  focus(selector) { if (keyed) this.strip.querySelector(selector)?.focus({ preventScroll: true }); }

  // Kopf der Tafel: worum es geht, beim eigenen Zug das Urteil (coach-show.js)
  heading() { return this.why.title; }

  escape() { this.close(); }

  // index: Schritt; auto: danach von selbst weiter
  async play(index, auto) {
    const run = ++this.run, steps = this.why.steps, step = steps[index];
    this.index = index;
    this.write(step);
    this.strip.querySelector('.why-head').innerHTML = this.heading(step);
    this.strip.querySelector('[data-why="say"]').hidden = !this.voiced();
    this.strip.querySelector('.why-count').textContent = `${index + 1} / ${steps.length}`;
    this.strip.querySelector('[data-why="-1"]').disabled = !index;
    const next = this.strip.querySelector('[data-why="1"]'), last = index === steps.length - 1;
    next.textContent = last ? '↻' : '›';
    next.title = last ? t('Nochmals von vorn') : t('Schritt weiter');
    next.setAttribute('aria-label', next.title);
    const alive = () => run === this.run;
    const since = performance.now();
    if (!this.mute) this.speak(step.say);
    this.mute = false;
    this.draw(calm() ? Infinity : 0);
    if (!calm()) { await this.perform(step, alive); if (!alive()) return; }
    if (!auto || last || step.wait) return;                 // wait: Hier entscheidet ein Knopf, ob es weitergeht
    // lang genug zum Lesen, die Überschrift auch, und die Stimme ausreden lassen
    await sleep(Math.max(700, 1300 + (step.title.length + step.text.length) * 34 - (performance.now() - since)));
    while (alive() && this.speaking()) await sleep(80);
    if (alive()) this.play(index + 1, true);
  }

  write(step) {
    const [title, text, scales, shift] = this.strip.querySelectorAll('.why-text > *');
    // dieselbe Farbe wie der Pfeil auf dem Brett
    title.dataset.kind = step.arrows?.at(-1)?.kind || '';
    title.textContent = step.title;
    text.textContent = step.text;
    shift.textContent = step.shift || '';                   // „Vorher: … Jetzt: …“
    this.weigh(scales, shift, step.scales, step.calm);
  }

  // Platz für den längsten Schritt freihalten: So bleiben die Knöpfe beim Blättern an derselben Stelle
  reserve(steps, keep = false) {
    const node = this.strip.querySelector('.why-text');
    const before = keep ? parseFloat(node.style.minHeight) || 0 : 0;
    node.style.minHeight = '';
    const most = before || steps.length > 1 ? Math.max(...steps.map((step) => { this.write(step); return node.offsetHeight; }), before) : 0;
    if (most) node.style.minHeight = `${most}px`;
  }

  // Tausch-Waage: was man hergibt und was man dafür bekommt, mit dem Wert in Bauern
  // calm: Man steht trotzdem gut, dann ohne Urteil
  weigh(node, foot, scales, calm = false) {
    node.replaceChildren();
    node.hidden = !scales;
    if (!scales) return;
    const { gives, gets, color, long } = scales, other = color === 'w' ? 'b' : 'w', sum = (types) => types.reduce((all, type) => all + VALUE[type], 0);
    for (const [label, types, side] of [[t('Du gibst'), gives, color], [t('Du bekommst'), gets, other]]) {
      const row = document.createElement('span');
      row.append(Object.assign(document.createElement('b'), { textContent: label }));
      const kinds = [...new Set(types)], many = kinds.length > 2;       // ab drei Arten nur die Figuren, sonst passt die Zeile nicht in die Tafel
      for (const type of kinds) {
        const n = types.filter((one) => one === type).length, item = document.createElement('i'), name = n > 1 ? `${n} ${MANY[type]}` : PIECE[type].name;
        for (let i = 0; i < (many ? n : 1); i++) item.append(Object.assign(document.createElement('img'), { src: this.pieceImage(side, type), alt: many && !i ? name : '' }));
        item.append(`${many ? '' : `${name} `}${n * VALUE[type]}`);
        row.append(item);
      }
      node.append(row, ' ');
    }
    const given = sum(gives), got = sum(gets) || t('nichts');
    foot.prepend(`${long ? `${t('Am Ende')} ` : ''}${given === 1 ? tr`${given} Punkt für ${got}.` : tr`${given} Punkte für ${got}.`} ${calm ? '' : `${given > sum(gets) ? t('Das ist zu wenig.') : t('Das lohnt sich.')} `}`);
    // steht die Lektion schon als Knopf darunter, nicht nochmals als Link
    const name = t('Was Figuren wert sind'), offered = Array.isArray(this.actions) && this.actions.some(({ label }) => label.includes(name)), open = offered ? null : this.lesson();
    if (open) foot.append(' ', Object.assign(document.createElement('button'), { type: 'button', className: 'to-lesson', textContent: name, onclick: open }));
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

  // Klick aufs Brett: weiter; am Ende schliessen statt von vorn anfangen
  tap() { if (this.why && this.index === this.why.steps.length - 1) this.close(); else this.go(1); }

  close() { if (this.stop()) this.onClose(); }

  // Leertaste: weiter, am Ende schliessen
  next() { if (this.index < this.why.steps.length - 1) this.go(1); else this.close(); }

  stop() {
    if (!this.why) return false;
    const held = keyed && this.strip.contains(document.activeElement);
    this.why = null;
    this.run++;
    this.clear();
    this.strip.hidden = true;
    this.layout.classList.remove('is-why');
    if (held) this.back();
    return true;
  }

  // Brett gedreht oder Grafik gewechselt: den Schritt fertig neu zeichnen
  redraw() { if (this.why && (this.drawn !== this.board() || this.flipped !== this.board().flipped)) this.play(this.index, false); }

  // alles bis zum jetzigen Schritt; done: so viele seiner Fluchtfelder sind schon durchgestrichen
  draw(done) {
    const board = this.board();
    this.open(board);
    const fill = (square, cls) => this.fill(square, cls);
    const { king, steps, kind } = this.why, final = this.index === steps.length - 1;
    if (kind === 'mate') fill(king, 'why-king');
    const crosses = new Map();
    steps.slice(0, this.index + 1).forEach((step, i) => {
      const now = i === this.index, tries = now ? step.tries.slice(0, done) : step.tries;
      for (const square of step.own) if (now || final) fill(square, 'why-own');
      for (const square of step.gap) if (now) fill(square, 'why-gap');
      for (const from of step.from) if (now) fill(from, `why-from ${this.tones.get(from) || 'check'}`);
      for (const from of step.check) if (now || !i) this.beam(from, king, `check${now || final ? '' : ' faded'}`);
      for (const { square, by } of tries) {
        fill(square, `why-shut ${this.tones.get(by)}`);
        this.beam(by, square, `${this.tones.get(by)}${now || final ? '' : ' faded'}`);
        crosses.set(square, !now && !final);
      }
    });
    // Kreuze zuoberst; die aus früheren Schritten blass wie ihr Strahl
    for (const [square, faded] of crosses) this.cross(square, faded);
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
