// SVG-Brett: zeichnet die Stellung, Markierungen und Pfeile; Züge per Klick (Figur, dann Feld) oder per Ziehen.
// Das Brett kennt keine Regeln: Welche Felder möglich sind, fragt es über options.movesFrom(feld).
// Grundbrett: Felder, Markierungen, Pfeile, Züge. board-pixel.js leitet davon das Pixel-Brett mit eigenen Figuren ab (das
// flache Brett „Klassisch“ mit den SVG-Figuren gibt es seit dem 21.12.2026 nicht mehr).
// Züge laufen sichtbar vom Start- zum Zielfeld (setPosition mit motion); was sich bewegt, rechnet planMotion aus.
// Nach einem Sieg jubeln die Figuren (celebrate); wer wann wie hüpft, steht rein in units.js (cheerPlan, cheerAt).
// Die Verlierer weinen dazu (weepPlan, weepAt). Auf Knopfdruck tanzen alle im Takt (dance; die Schritte stehen in dance.js).
import { danceAt, beatKeeper } from './dance.js';
import { ANIM, CHEER, CHEER_FREE, CHEER_LIMIT, CHEER_REST, WEEP_REST, cheerPlan, cheerAt, weepPlan, weepAt, puddleAt } from './units.js';

const NS = 'http://www.w3.org/2000/svg';
const FILES = 'abcdefgh';

export function el(name, attrs = {}, parent = null) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.append(node);
  return node;
}

const same = (a, b) => Boolean(a && b && a.color === b.color && a.type === b.type);
// Bewegung ausgeschaltet? Gilt der eigene Schalter der App (app.js setMotion), nicht die Einstellung des Systems
// Das Leuchten der Pfeile hängt wie die Sterne an der Uhr, nicht am Zeichnen: drawArrows baut die Pfeile laufend neu (jede
// neue Zeile von Stockfish), und eine frisch gestartete Animation finge sonst jedes Mal von vorn an. Der negative Verzug
// stellt sie auf die Stelle, an der sie nach der Uhr gerade wäre.
const GLOW_MS = 1600;
let glowCount = 0, fadeCount = 0;   // eigene Namen für Filter und Verlauf je Pfeil, auch bei zwei Brettern
const glowClock = () => `animation-delay: -${Math.round((document.timeline?.currentTime ?? performance.now()) % GLOW_MS)}ms`;

// Pfeil als leichter Bogen: quadratische Kurve von Feldmitte zu Feldmitte, der Bauch rechts der Zugrichtung (side -1: links),
// je länger, desto mehr (höchstens 34). frame(s) gibt Punkt und Richtung nach der Bogenlänge s, at(s, quer) den Punkt quer nach
// rechts versetzt, line(von, bis) die Mittellinie als Pfad, box(rand) das Feld um den ganzen Bogen.
function bend(x1, y1, x2, y2, side = 1) {
  const chord = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / chord, uy = (y2 - y1) / chord, bulge = side * Math.min(34, chord * 0.12);
  const cx = (x1 + x2) / 2 - uy * bulge, cy = (y1 + y2) / 2 + ux * bulge, N = 48, samples = [], lengths = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = (1 - t) ** 2, m = 2 * (1 - t) * t, c = t * t;
    samples.push([a * x1 + m * cx + c * x2, a * y1 + m * cy + c * y2]);
    if (i) lengths.push(lengths[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
  }
  const frame = (s) => {
    let i = 1;
    while (i < N && lengths[i] < s) i++;
    const [ax, ay] = samples[i - 1], [bx, by] = samples[i], d = lengths[i] - lengths[i - 1], f = (s - lengths[i - 1]) / d;
    return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, dx: (bx - ax) / d, dy: (by - ay) / d };
  };
  const at = (s, across = 0) => { const p = frame(s); return `${(p.x - p.dy * across).toFixed(1)},${(p.y + p.dx * across).toFixed(1)}`; };
  const line = (from, to) => {
    const n = Math.max(2, Math.ceil((to - from) / 14));
    return 'M' + Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n).replace(',', ' ')).join('L');
  };
  const xs = [x1, x2, cx], ys = [y1, y2, cy], low = (v) => Math.min(...v), high = (v) => Math.max(...v);
  const box = (pad) => ({ x: low(xs) - pad, y: low(ys) - pad, width: high(xs) - low(xs) + 2 * pad, height: high(ys) - low(ys) + 2 * pad });
  return { length: lengths[N], frame, at, line, box };
}
// Pfeile vom selben Feld in dieselbe Richtung, der eine weiter als der andere: Sie lägen aufeinander. arrows: der beste zuerst.
// Ergebnis in der Reihenfolge des Zeichnens: der beste oben, aber der kürzere über dem längeren; side: Der schwächere biegt sich nach links.
// Eine nummerierte Zugfolge liegt dagegen, wie sie gespielt wird: der spätere Zug über dem früheren
export function layered(arrows) {
  const step = ({ from, to }) => [to.charCodeAt(0) - from.charCodeAt(0), to[1] - from[1]], reach = (arrow) => Math.max(...step(arrow).map(Math.abs));
  const ray = (arrow) => { const [x, y] = step(arrow); return x && y && Math.abs(x) !== Math.abs(y) ? null : arrow.from + Math.sign(x) + Math.sign(y); };
  const same = (a, b) => ray(a) && ray(a) === ray(b), order = [];
  for (let i = arrows.length - 1; i >= 0; i--) {
    const arrow = { ...arrows[i], side: arrows.some((other, k) => k < i && same(other, arrows[i])) ? -1 : 1 };
    const shorter = order.findIndex((other) => same(other, arrow) && reach(other) < reach(arrow));
    order.splice(shorter < 0 ? order.length : shorter, 0, arrow);
  }
  return order.sort((a, b) => (a.n || 0) - (b.n || 0));
}
export const calm = () => typeof document !== 'undefined' && document.documentElement.dataset.motion === 'off';
// Staub, Funken und Konfetti fliegen in Stufen, wie es zur Pixelgrafik passt: so viele Orte je Flug. Bis 25.12.2026 waren
// es 6 und 14 (Teilchen alle 50 bis 87 ms, Konfetti alle 107 bis 171 ms); der Nutzer wollte die Bewegungen etwas flüssiger.
export const PARTICLE_STEPS = 10, CONFETTI_STEPS = 24;
// ---------- Bewegung ohne eigene Ebenen ----------
// Wie element.animate, nur setzt jedes Bild die Werte selbst (style), statt sie dem Browser als Animation zu übergeben.
// Grund: Eine laufende transform- oder opacity-Animation hebt Chrome auf eine eigene Ebene, und jede Figur, die darüber
// liegt, kommt dann ebenfalls auf eine eigene Ebene und wird unscharf gerastert (siehe auch board-pixel.js pulse).
// Kann: frames mit offset und easing je Abschnitt; duration, delay, easing, fill. Zurück kommt { onfinish, finished,
// finish(), cancel() } wie bei einer Animation des Browsers.
const BEZIER = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
function curve(text = 'linear') {
  const name = { 'step-end': 'steps(1, end)', 'step-start': 'steps(1, start)' }[text] || text;
  const steps = /^steps\(\s*(\d+)\s*(?:,\s*(?:jump-)?(start|end|none|both))?\s*\)$/.exec(name);
  if (steps) {
    const n = Number(steps[1]), kind = steps[2] || 'end';
    return (p) => {
      if (p >= 1) return 1;
      if (kind === 'none') return n > 1 ? Math.min(Math.floor(p * n), n - 1) / (n - 1) : 0;
      if (kind === 'start') return Math.min(Math.floor(p * n) + 1, n) / n;
      if (kind === 'both') return (Math.floor(p * n) + 1) / (n + 1);
      return Math.floor(p * n) / n;
    };
  }
  const cubic = /^cubic-bezier\(([^)]+)\)$/.exec(name);
  const points = cubic ? cubic[1].split(',').map(Number) : BEZIER[name];
  if (!points) return (p) => p;
  const [x1, y1, x2, y2] = points, at = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (p) => {
    if (p <= 0 || p >= 1) return p <= 0 ? 0 : 1;
    let low = 0, high = 1, t = p;
    for (let i = 0; i < 24; i++) { t = (low + high) / 2; if (at(t, x1, x2) < p) low = t; else high = t; }
    return at(t, y1, y2);
  };
}
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
// zwei Werte gleichen Aufbaus (z. B. 'translate(4px, 0px)') Zahl für Zahl mischen; sonst springt der Wert in der Mitte
function mix(a, b, f) {
  const from = String(a), to = String(b), na = from.match(NUMBER) || [], nb = to.match(NUMBER) || [];
  if (na.length !== nb.length || from.replace(NUMBER, '#') !== to.replace(NUMBER, '#')) return f < 0.5 ? from : to;
  let i = 0;
  return from.replace(NUMBER, () => { const value = Number(na[i]) + (Number(nb[i]) - Number(na[i])) * f; i++; return String(Math.round(value * 1000) / 1000); });
}
export function play(node, frames, { duration = 0, delay = 0, easing = 'linear', fill = 'none' } = {}) {
  const offsets = frames.map((frame) => frame.offset);
  if (offsets[0] == null) offsets[0] = frames.length > 1 ? 0 : 1;
  if (offsets[offsets.length - 1] == null) offsets[offsets.length - 1] = 1;
  for (let i = 1; i < offsets.length - 1; i++) if (offsets[i] == null) {
    let j = i;
    while (offsets[j] == null) j++;
    for (let k = i; k < j; k++) offsets[k] = offsets[i - 1] + ((offsets[j] - offsets[i - 1]) * (k - i + 1)) / (j - i + 1);
  }
  const props = [...new Set(frames.flatMap((frame) => Object.keys(frame)))].filter((key) => !['offset', 'easing', 'composite'].includes(key));
  const keys = Object.fromEntries(props.map((prop) => [prop, frames.map((frame, i) => [offsets[i], frame[prop], curve(frame.easing)]).filter(([, value]) => value !== undefined)]));
  const overall = curve(easing);
  const apply = (p) => {
    for (const prop of props) {
      const list = keys[prop];
      let i = 0;
      while (i < list.length - 2 && p >= list[i + 1][0]) i++;
      const [o1, v1, ease] = list[i], [o2, v2] = list[Math.min(i + 1, list.length - 1)];
      node.style[prop] = o2 > o1 ? mix(v1, v2, ease(Math.min(1, Math.max(0, (p - o1) / (o2 - o1))))) : v2;
    }
  };
  const clear = () => { for (const prop of props) node.style[prop] = ''; };
  const keepStart = fill === 'backwards' || fill === 'both', keepEnd = fill === 'forwards' || fill === 'both';
  const start = performance.now() + delay;
  const animation = { onfinish: null, playState: 'running' };
  let done = false, frameId = 0, resolve;
  animation.finished = new Promise((ok) => { resolve = ok; });
  animation.finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frameId);
    if (keepEnd) apply(overall(1)); else clear();
    animation.playState = 'finished';
    resolve(animation);
    if (animation.onfinish) animation.onfinish({ target: animation });
  };
  animation.cancel = () => { if (done) return; done = true; cancelAnimationFrame(frameId); clear(); animation.playState = 'idle'; };
  const tick = (now) => {
    if (done) return;
    const t = now - start;
    if (t >= duration && t >= 0) { animation.finish(); return; }
    if (t >= 0) apply(overall(t / duration));
    frameId = requestAnimationFrame(tick);
  };
  if (keepStart || delay <= 0) apply(overall(0));
  frameId = requestAnimationFrame(tick);
  return animation;
}
// Die Sterne der Lernaufgaben ruhen wie alles andere nur mit dem Schalter der App
export const starsCalm = calm;
// Takt der Sterne: Der Puls hängt an der Uhr, nicht am Zeichnen. So springt er nicht, wenn drawMarks die Sterne neu baut;
// je Feld um ein paar Schritte versetzt, damit nicht alle im Gleichschritt leuchten.
export const starPhase = (x, y, period, steps) => {
  const shift = ((x / 100 + 3 * (y / 100)) % steps) * (period / steps);
  return `--star-t: -${Math.round((performance.now() + shift) % period)}ms`;
};
const STAR_PERIOD = 2600;
const starPoints = (cx, cy, outer, inner) => Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? inner : outer, angle = (i * Math.PI) / 5;
  return `${(cx + r * Math.sin(angle)).toFixed(1)},${(cy - r * Math.cos(angle)).toFixed(1)}`;
}).join(' ');

// Was hat sich von einer Stellung zur nächsten bewegt? before/after: Map Feld → { color, type }, last: [von, nach].
// Ergebnis { moves: [{ from, to, piece, was }], captured: [{ square, piece }] } oder null, wenn es kein einzelner Zug
// (vor oder zurück) ist. was = Figur vor dem Zug (bei der Umwandlung der Bauer); captured = was dabei vom Brett geht
// (bei en passant ein anderes Feld als das Zielfeld). Rein, ohne DOM: getestet in tests-core.js.
export function planMotion(before, after, last = []) {
  const appear = [...after.keys()].filter((square) => !same(before.get(square), after.get(square)));
  const vanish = [...before.keys()].filter((square) => !same(before.get(square), after.get(square)));
  if (!appear.length || appear.length > 2 || vanish.length > 3) return null;
  const moves = [];
  for (const to of appear) {
    const piece = after.get(to);
    let index = vanish.findIndex((square) => square !== to && same(before.get(square), piece));
    // Umwandlung: der Bauer vom Ausgangsfeld kommt als neue Figur an
    if (index < 0 && to === last[1]) index = vanish.findIndex((square) => square === last[0] && before.get(square).color === piece.color && before.get(square).type === 'p');
    if (index < 0) continue;
    const [from] = vanish.splice(index, 1);
    moves.push({ from, to, piece, was: before.get(from) });
  }
  if (!moves.length) return null;
  const mover = moves[0].piece.color;
  const captured = [];
  for (const { to } of moves) if (before.has(to) && before.get(to).color !== mover) captured.push({ square: to, piece: before.get(to) });
  for (const square of vanish) if (before.get(square).color !== mover && !after.has(square)) captured.push({ square, piece: before.get(square) });
  return { moves, captured };
}

// Dauer eines Zugs in ms: Gegnerzug ('slow') gut sichtbar, vorher leuchtet das Startfeld kurz auf (delay);
// eigener Zug ('fast') flott. distance in Feldern.
export function motionTiming(kind, distance) {
  if (kind === 'slow') return { delay: 260, duration: Math.round(Math.min(900, 480 + distance * 60)) };
  return { delay: 0, duration: Math.round(Math.min(480, 230 + distance * 36)) };
}

export class Board {
  // options: movesFrom(square) → [{ to, capture, own, strong }] (own = spielbar, strong = kräftige Punkte auch ohne own),
  // onMove(from, to), onSelect(square | null), onSquare(square) → true, wenn der Klick damit erledigt ist
  // onMiss(from, to, dragged): Die gewählte Figur sollte auf ein Feld, auf das sie nicht darf; onStuck(square): Eine Figur
  // ohne einen erlaubten Zug ist angewählt
  constructor(svg, options) {
    this.svg = svg;
    this.options = options;
    this.flipped = false;
    this.pieces = new Map();   // Feld → { color, type }
    this.selected = null;
    this.preselected = null;   // von selbst gewählt (Lektion), noch nicht angeklickt
    this.marks = { last: [], check: null, mate: null, attack: [], hint: [], goals: [], blocked: [] };
    this.arrows = [];
    this.drag = null;
    this.running = null;       // laufende Zugbewegung: { animations, land }
    this.party = null;         // laufender Jubel samt Weinen der Verlierer: { cast, started, … }
    this.rave = null;          // laufender Tanz auf Knopfdruck: { units, frameId, timer, onEnd }
    svg.setAttribute('viewBox', '0 0 800 800');
    this.layers = {};
    for (const name of ['squares', 'marks', 'flash', 'coords', 'dots', 'pieces', 'arrows', 'fx', 'drag']) this.layers[name] = el('g', { class: `layer-${name}` }, svg);
    // Rahmen ums Brett mit Ziffern (links) und Buchstaben (unten): Schmuck, liegt unter dem Brett in .board-wrap
    this.rim = null;
    if (svg.parentElement?.classList.contains('board-wrap')) {
      this.rim = document.createElement('div');
      this.rim.className = `board-rim ${svg.classList.contains('pixel-board') ? 'pixel-rim' : 'flat-rim'}`;
      this.rim.setAttribute('aria-hidden', 'true');
      this.rim.innerHTML = `<div class="rim-ranks">${'<span></span>'.repeat(8)}</div><div class="rim-files">${'<span></span>'.repeat(8)}</div>`;
      svg.parentElement.insertBefore(this.rim, svg);
    }
    svg.addEventListener('pointerdown', (e) => this.down(e));
    svg.addEventListener('pointermove', (e) => this.move(e));
    svg.addEventListener('pointerup', (e) => this.up(e));
    svg.addEventListener('pointercancel', () => this.endDrag());
    // am Handy: Wer eine Figur zieht, schiebt nicht die Seite. touch-action: none an den Figuren wirkt in Chromium nicht auf
    // SVG-Kinder, und das Brett lässt pan-y zu; ohne das bricht der Browser jedes Ziehen mit pointercancel ab
    svg.addEventListener('touchmove', (e) => { if (this.drag) e.preventDefault(); }, { passive: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stopCelebrating(); });
    this.drawSquares();
  }

  xy(square) {
    const file = FILES.indexOf(square[0]), rank = Number(square[1]) - 1;
    return this.flipped ? [(7 - file) * 100, rank * 100] : [file * 100, (7 - rank) * 100];
  }

  // Punkt des Zeigers in Einheiten des Bretts (0…800)
  point(event) {
    const box = this.svg.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * 800, ((event.clientY - box.top) / box.height) * 800];
  }

  squareAt(event) {
    const [px, py] = this.point(event);
    let x = Math.floor(px / 100), y = Math.floor(py / 100);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    if (this.flipped) x = 7 - x; else y = 7 - y;
    return FILES[x] + (y + 1);
  }

  // Bild einer Figur und sein Platz im Feld (Versatz zur linken oberen Ecke des Felds)
  sprite(piece) { return { href: `pieces/${piece.color}${piece.type.toUpperCase()}.svg`, dx: 4, dy: 4, width: 92, height: 92 }; }

  // Beschriftung im Rahmen: von oben nach unten die Reihen, von links nach rechts die Linien; dreht mit dem Brett
  drawRim() {
    if (!this.rim) return;
    const [ranks, files] = this.rim.children;
    for (let i = 0; i < 8; i++) {
      ranks.children[i].textContent = this.flipped ? i + 1 : 8 - i;
      files.children[i].textContent = FILES[this.flipped ? 7 - i : i];
    }
  }

  drawSquares() {
    const { squares } = this.layers;
    squares.replaceChildren();
    this.drawRim();
    for (let file = 0; file < 8; file++) for (let rank = 1; rank <= 8; rank++) {
      const square = FILES[file] + rank;
      const [x, y] = this.xy(square);
      const dark = (file + rank) % 2 === 1;
      el('rect', { x, y, width: 100, height: 100, class: dark ? 'sq dark' : 'sq light' }, squares);
    }
  }

  flip(flipped) {
    if (this.flipped === flipped) return;
    this.stopCelebrating();
    this.settle();
    this.flipped = flipped;
    this.drawSquares();
    this.draw();
  }

  // board: chess.board(); marks: { last: [von, nach], check: Feld, hint: [Felder] }, dazu für einen sichtbaren Zug
  // motion: 'slow' | 'fast' (ohne: die Figuren stehen sofort da) und onLand(): wird gerufen, wenn der Zug zu Ende
  // gelaufen ist (sofort, wenn nichts läuft). onCue(name, info) meldet, was unterwegs geschieht (nur das Pixel-Brett:
  // Losgehen, Treffer, Aufsetzen – dort gehören die Klänge hin). marks.mate: Feld des mattgesetzten Königs,
  // marks.attack: Felder der Figuren, die ihn mattsetzen (roter Rahmen).
  setPosition(board, { motion = null, onLand = null, onCue = null, ...marks } = {}) {
    this.stopCelebrating();
    this.settle();
    this.endDrag();
    const before = this.pieces, dropped = this.dropped;
    this.dropped = false;
    this.pieces = new Map(board.flat().filter(Boolean).map((p) => [p.square, { color: p.color, type: p.type }]));
    this.marks = { last: [], check: null, mate: null, attack: [], hint: [], goals: [], blocked: [], ...marks };
    this.selected = null;
    this.layers.fx.replaceChildren();
    this.draw();
    const plan = motion && before.size ? planMotion(before, this.pieces, this.marks.last) : null;
    if (plan) this.animate(plan, dropped ? 'drop' : motion, onLand, onCue);
    else if (onLand) onLand();
  }

  setHint(squares) { this.marks.hint = squares; this.drawMarks(); }

  // arrows: [{ from, to, kind: 'rank1'…'rank5' | 'threat' …, faded, n: Nummer in einer Zugfolge }]
  setArrows(arrows) { this.arrows = arrows; this.drawArrows(); }

  draw() { this.drawMarks(); this.drawPieces(); this.drawArrows(); }

  drawMarks() {
    const { marks, dots } = this.layers;
    marks.replaceChildren();
    dots.replaceChildren();
    const fill = (square, cls) => { const [x, y] = this.xy(square); el('rect', { x, y, width: 100, height: 100, class: cls }, marks); };
    for (const square of this.marks.last) fill(square, 'mark-last');
    for (const square of this.marks.hint) fill(square, 'mark-hint');
    // Felder, auf die der König nicht darf (Lektion „Matt und Patt“): roter Schimmer und ein Kreuz
    for (const square of this.marks.blocked) {
      const [x, y] = this.xy(square), group = el('g', { class: 'mark-blocked' }, marks);
      el('rect', { x, y, width: 100, height: 100, class: 'blocked-tint' }, group);
      // zuerst der dunkle Rand, darauf das rote Kreuz
      for (const cls of ['blocked-x edge', 'blocked-x']) el('path', { d: `M${x + 30} ${y + 30}L${x + 70} ${y + 70}M${x + 70} ${y + 30}L${x + 30} ${y + 70}`, class: cls }, group);
    }
    for (const square of this.marks.goals) this.star(...this.xy(square), marks);
    const goals = new Set(this.marks.goals);
    if (this.marks.check) fill(this.marks.check, 'mark-check');
    for (const square of this.marks.attack) { const [x, y] = this.xy(square); el('rect', { x: x + 4, y: y + 4, width: 92, height: 92, rx: 3, class: 'mark-attack' }, marks); }
    for (const image of this.layers.pieces.children) image.classList.toggle('is-selected', image.dataset.square === this.selected);
    if (!this.selected) return;
    fill(this.selected, 'mark-selected');
    const [sx, sy] = this.xy(this.selected);
    el('ellipse', { cx: sx + 48, cy: sy + 76, rx: 36, ry: 17, class: 'select-ring' }, marks);
    // Pixel-Brett: goldene Eckklammern wie die Auswahlrahmen in Warcraft 2; auf dem gelben Feld des letzten Zugs heller
    this.brackets(sx, sy, `select-frame${this.marks.last.includes(this.selected) ? ' on-last' : ''}`, marks);
    for (const target of this.options.movesFrom(this.selected)) {
      const [x, y] = this.xy(target.to);
      // Ziel eines empfohlenen Zugs (die Pfeile sind weg, solange etwas gewählt ist): in der Farbe seines Pfeils
      const cls = (target.own || target.strong ? 'target' : 'target other') + (target.rank ? ` best rank${Math.min(target.rank, 3)}` : '');
      const tag = cls.replace('target', '').replace(' other', '');
      // klassisch: Punkt und Ring; Pixel-Brett: Raute und rote Klammern (CSS zeigt je nur eines)
      // auf einem Stern: feiner Ring bzw. helle Klammern ums Feld, damit der Stern frei bleibt
      if (goals.has(target.to)) {
        el('circle', { cx: x + 50, cy: y + 50, r: 44, class: `${cls} around` }, dots);
        this.brackets(x, y, `target-frame goal${cls.includes('other') ? ' other' : ''}${tag}`, dots);
      } else if (target.capture) {
        el('circle', { cx: x + 50, cy: y + 50, r: 43, class: `${cls} ring` }, dots);
        this.brackets(x, y, `target-frame${cls.includes('other') ? ' other' : ''}${tag}`, dots);
      } else {
        el('circle', { cx: x + 50, cy: y + 50, r: target.rank ? 21 : 15, class: `${cls} dot` }, dots);
        const diamond = el('g', { class: `target-diamond${cls.includes('other') ? ' other' : ''}${tag}` }, dots);
        const d = target.rank ? 21 : 16;
        const points = `${x + 50},${y + 50 - d} ${x + 50 + d},${y + 50} ${x + 50},${y + 50 + d} ${x + 50 - d},${y + 50}`;
        for (const part of ['edge', 'line']) el('polygon', { points, class: part }, diamond);
      }
    }
  }

  // Vier Eckklammern um ein Feld (Ecke oben links bei x, y); die innere Gruppe kann CSS um die Feldmitte skalieren
  brackets(x, y, cls, parent) {
    const inner = el('g', { class: cls }, el('g', { transform: `translate(${x} ${y})` }, parent));
    const d = 'M6 31V6H31M69 6H94V31M94 69V94H69M31 94H6V69';
    for (const part of ['edge', 'line']) el('path', { d, class: part }, inner);
  }

  // Verläufe der Sterne, einmal je Brett
  starDefs() {
    if (this.defs) return;
    this.defs = el('defs', {});
    this.svg.prepend(this.defs);
    const stops = (node, list) => { for (const [offset, color, opacity = 1] of list) el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, node); };
    stops(el('radialGradient', { id: 'starHalo' }, this.defs), [[0, '#fff3b0', 0.95], [0.45, '#ffc933', 0.6], [0.75, '#ffb020', 0.22], [1, '#ffb020', 0]]);
    stops(el('linearGradient', { id: 'starGold', x1: 0, y1: 0, x2: 0, y2: 1 }, this.defs), [[0, '#fff3a3'], [0.45, '#ffd21f'], [1, '#f59e0b']]);
  }

  // Körper des Sterns um die Mitte (50, 52): goldener Verlauf, heller Kern, kleines Glanzlicht
  starBody(parent) {
    const body = el('g', { class: 'body' }, parent);
    el('polygon', { points: starPoints(50, 52, 34, 14.5), class: 'gold' }, body);
    el('polygon', { points: starPoints(50, 53, 17, 7.5), class: 'core' }, body);
    el('path', { d: 'M71 20 L73.5 28.5 L82 31 L73.5 33.5 L71 42 L68.5 33.5 L60 31 L68.5 28.5Z', class: 'glint' }, body);
    return body;
  }

  // Ziel einer Lernaufgabe: ein Stern, der auf dem Feld liegt und sanft leuchtet (Puls in learn.css)
  star(x, y, parent) {
    this.starDefs();
    const group = el('g', { class: 'goal-star', transform: `translate(${x} ${y})`, style: starPhase(x, y, STAR_PERIOD, 8) }, parent);
    el('circle', { cx: 50, cy: 52, r: 48, class: 'halo' }, group);
    this.starBody(group);
  }

  // Stern eingesammelt: Er hebt ab und verglüht, ein Ring und ein paar Funken gehen vom Feld weg. Läuft einmal in der
  // Effekt-Ebene und räumt sich selbst weg; ohne Bewegung passiert nichts (der Stern ist einfach weg).
  collectStar(square) {
    const layer = this.layers.fx;
    if (starsCalm() || typeof layer.animate !== 'function') return;
    const [x, y] = this.xy(square);
    this.starDefs();
    const group = el('g', { class: 'star-pop', transform: `translate(${x} ${y})` }, layer);
    const ring = el('circle', { cx: 50, cy: 52, r: 30, class: 'ring' }, group);
    play(ring, [{ transform: 'scale(0.6)', opacity: 0.95 }, { transform: 'scale(1.55)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'both' });
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + 0.4, reach = i % 2 ? 44 : 58;
      const dot = el('circle', { cx: 50, cy: 52, r: i % 2 ? 3.5 : 5, class: `bit b${i % 2}` }, group);
      play(dot, [
        { transform: 'translate(0px, 0px)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach - 10}px)`, opacity: 0 },
      ], { duration: 480 + (i % 3) * 60, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' });
    }
    play(this.starBody(group), [
      { transform: 'translateY(0px) scale(1) rotate(0deg)', opacity: 1 },
      { transform: 'translateY(-14px) scale(1.3) rotate(10deg)', opacity: 1, offset: 0.35 },
      { transform: 'translateY(-46px) scale(0.5) rotate(36deg)', opacity: 0 },
    ], { duration: 620, easing: 'ease-out', fill: 'both' }).onfinish = () => group.remove();
  }

  image(square, piece, parent) {
    const [x, y] = this.xy(square);
    const { href, dx, dy, width, height } = this.sprite(piece);
    const image = el('image', { x: x + dx, y: y + dy, width, height, href, class: 'piece' }, parent);
    image.dataset.square = square;
    return image;
  }

  drawPieces() {
    const layer = this.layers.pieces;
    layer.replaceChildren();
    // von oben nach unten: Figuren weiter unten dürfen die Reihe darüber leicht überdecken
    const order = [...this.pieces.keys()].sort((a, b) => this.xy(a)[1] - this.xy(b)[1]);
    for (const square of order) this.image(square, this.pieces.get(square), layer).classList.toggle('is-selected', square === this.selected);
  }

  // Pfeile als leichter Bogen (bend). Der beste Zug und die Drohung pulsieren wie ein Herzschlag: Der weiche Schein dahinter
  // schwillt an, der Pfeil leuchtet auf, zum Ziel hin heller, und kurz danach glüht die Spitze. Das Leuchten sind Filter nur
  // über diesem Pfeil (Feld in Brett-Massen, weil eine gerade Linie keine Höhe hat); bewegt werden nur stroke-dashoffset,
  // stroke-opacity und fill-opacity (malen neu, keine eigene Ebene: Die Figuren bleiben scharf).
  drawArrows() {
    const layer = this.layers.arrows;
    layer.replaceChildren();
    const numbers = [];
    // schwächere Pfeile zuerst, damit der beste oben liegt
    for (const arrow of layered(this.arrows)) {
      const [x1, y1] = this.xy(arrow.from).map((v) => v + 50), [x2, y2] = this.xy(arrow.to).map((v) => v + 50);
      const strong = arrow.kind === 'rank1' || arrow.kind === 'threat', width = strong ? 17 : 11;
      const curve = bend(x1, y1, x2, y2, arrow.side), head = width * 2.3, tip = curve.length - 12, start = 26, base = tip - head;
      // Spitze in Richtung ihres eigenen Stücks Bogen, Schaft als Streifen entlang der Kurve
      const end = curve.frame(tip), root = curve.frame(base), size = Math.hypot(end.x - root.x, end.y - root.y);
      const hx = (end.x - root.x) / size, hy = (end.y - root.y) / size;
      const wing = (across) => `${(root.x - hy * across).toFixed(1)},${(root.y + hx * across).toFixed(1)}`;
      const spike = [wing(head * 0.62), `${end.x.toFixed(1)},${end.y.toFixed(1)}`, wing(-head * 0.62)];
      const n = Math.max(2, Math.ceil((base - start) / 14));
      const edge = (across) => Array.from({ length: n + 1 }, (_, i) => curve.at(start + ((base - start) * i) / n, across));
      const glow = strong && !arrow.faded && !calm(), id = glow ? ++glowCount : 0, clock = glow ? glowClock() : '';
      // Anfang bei der Figur: von ganz durchsichtig weich einblenden, dann wirkt der Pfeil nicht hart abgeschnitten
      const own = ++fadeCount, from = curve.frame(start), full = curve.frame(start + Math.min(60, (base - start) * 0.6)), area = curve.box(60);
      const mask = el('mask', { id: `arrowStart${own}`, maskUnits: 'userSpaceOnUse', ...area }, layer);
      const ramp = el('linearGradient', { id: `arrowRamp${own}`, gradientUnits: 'userSpaceOnUse', x1: from.x, y1: from.y, x2: full.x, y2: full.y }, mask);
      for (const [offset, opacity] of [[0, 0], [0.35, 0.22], [0.7, 0.72], [1, 1]]) el('stop', { offset, 'stop-color': '#fff', 'stop-opacity': opacity }, ramp);
      el('rect', { ...area, fill: `url(#arrowRamp${own})` }, mask);
      const group = el('g', { mask: `url(#arrowStart${own})` }, layer);
      if (glow) {
        const back = el('g', { class: `arrow-glow ${arrow.kind}` }, group), box = curve.box(60);
        const fade = el('linearGradient', { id: `arrowFade${id}`, gradientUnits: 'userSpaceOnUse', x1, y1, x2, y2 }, back);
        for (const [offset, opacity] of [[0, 0.15], [0.45, 0.55], [1, 1]]) el('stop', { offset, 'stop-opacity': opacity }, fade);
        const soft = el('filter', { id: `arrowSoft${id}`, filterUnits: 'userSpaceOnUse', ...box }, back);
        el('feGaussianBlur', { stdDeviation: 10 }, soft);
        const shine = el('filter', { id: `arrowShine${id}`, filterUnits: 'userSpaceOnUse', ...box }, back);
        el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 6, result: 'wide' }, shine);
        el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 2, result: 'soft' }, shine);
        const merge = el('feMerge', {}, shine);
        for (const part of ['wide', 'wide', 'soft', 'SourceGraphic']) el('feMergeNode', { in: part }, merge);
        el('path', { d: curve.line(start, tip), class: 'glow-aura', 'stroke-width': 40, filter: `url(#arrowSoft${id})`, style: clock }, back);
      }
      const outline = [...edge(width / 2), ...spike, ...edge(-width / 2).reverse()].join(' ');
      // der rote Pfeil hat aussen einen dunklen Rand: Mit Rot-Grün-Schwäche verschwimmt sein Rot mit den hellen Feldern
      if (arrow.kind === 'threat') el('polygon', { points: outline, class: `arrow-edge${arrow.faded ? ' faded' : ''}` }, group);
      el('polygon', { points: outline, class: `arrow ${arrow.kind}${arrow.faded ? ' faded' : ''}` }, group);
      if (glow) {
        const front = el('g', { class: `arrow-glow ${arrow.kind}`, filter: `url(#arrowShine${id})` }, group);
        el('polygon', { points: outline, class: 'glow-body', fill: `url(#arrowFade${id})`, style: clock }, front);
        el('polygon', { points: spike.join(' '), class: 'glow-tip', style: clock }, front);
      }
      if (arrow.n) numbers.unshift({ ...arrow, curve });
    }
    // Zugfolge: die Nummer in der Mitte des Pfeils; liegt dort schon eine andere, weicht sie auf ihm aus
    const taken = [];
    for (const { n, kind, faded, curve } of numbers.sort((a, b) => a.n - b.n)) {
      // ein Pfeil über ein einziges Feld verschwände unter seiner Nummer: Dann steht sie daneben
      const beside = (across) => { const p = curve.frame(curve.length / 2); return { x: p.x - p.dy * across, y: p.y + p.dx * across }; };
      const spots = curve.length < 150 ? [42, -42].map(beside) : [0.5, 0.36, 0.64, 0.24].map((part) => curve.frame(curve.length * part)), { x, y } = spots.find((spot) => taken.every((other) => Math.hypot(spot.x - other.x, spot.y - other.y) > 46)) || spots[0];
      taken.push({ x, y });
      const badge = el('g', { class: `arrow-number ${kind}${faded ? ' faded' : ''}` }, layer);
      el('rect', { x: x - 19, y: y - 19, width: 38, height: 38, rx: 7 }, badge);
      el('text', { x, y: y + 1 }, badge).textContent = n;
    }
    // Namensschilder der Figuren (Lektion 1): { a1: 'Turm', d3e3: 'Bauern' }, bei zwei Feldern in ihrer Mitte
    for (const [squares, name] of Object.entries(this.marks.names || {})) {
      const spots = squares.match(/../g).map((square) => this.xy(square)), x = spots.reduce((sum, [left]) => sum + left, 0) / spots.length + 50, y = spots[0][1] + 84;
      const tag = el('g', { class: 'name-tag' }, layer), back = el('rect', { y: y - 16, height: 32, rx: 6 }, tag), word = el('text', { x, y: y + 1 }, tag);
      word.textContent = name;
      const width = (word.getComputedTextLength() || 14 * name.length) + 12;
      back.setAttribute('x', x - width / 2);
      back.setAttribute('width', width);
    }
  }

  // ---------- Zugbewegung ----------
  // kind: 'slow' (Gegner), 'fast' (eigener Klick, Zurück/Vor), 'drop' (gezogen: steht schon, nur Aufsetzen und Schlag)
  animate(plan, kind, onLand) {
    const { pieces, flash } = this.layers;
    const still = kind === 'drop' || calm() || typeof pieces.animate !== 'function';
    const animations = [], ghosts = [];
    // geschlagene Figuren bleiben stehen, bis der Schlag ankommt
    for (const { square, piece } of plan.captured) {
      const ghost = this.image(square, piece, null);
      ghost.classList.add('ghost');
      pieces.prepend(ghost);
      ghosts.push(ghost);
    }
    let delay = 0, longest = 0;
    for (const { from, to, piece, was } of plan.moves) {
      const image = pieces.querySelector(`.piece:not(.ghost)[data-square="${to}"]`);
      if (!image || still) continue;
      const [x1, y1] = this.xy(from), [x2, y2] = this.xy(to);
      const dx = x1 - x2, dy = y1 - y2, distance = Math.hypot(dx, dy) / 100;
      const timing = motionTiming(kind, distance);
      delay = timing.delay;
      longest = Math.max(longest, timing.duration);
      pieces.append(image);                                   // die laufende Figur liegt oben
      if (!same(piece, was)) {                                // Umwandlung: als Bauer laufen, als neue Figur ankommen
        const arrive = this.sprite(piece).href;
        image.setAttribute('href', this.sprite(was).href);
        image.walked = () => image.setAttribute('href', arrive);
      }
      const hop = (was.type === 'n' ? 46 : 16) + distance * 3;
      animations.push(play(image, [
        { transform: `translate(${dx}px, ${dy}px)`, easing: 'ease-out' },
        { transform: `translate(${dx / 2}px, ${dy / 2 - hop}px)`, easing: 'ease-in' },
        { transform: 'translate(0px, 0px)' },
      ], { duration: timing.duration, delay, fill: 'backwards' }));
      // Startfeld leuchtet kurz auf, bevor sich die Figur des Gegners bewegt
      if (delay) {
        const glow = el('rect', { x: x1, y: y1, width: 100, height: 100, class: 'mark-from' }, flash);
        play(glow, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: delay + timing.duration * 0.5, easing: 'steps(6, end)', fill: 'both' });
      }
    }
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      this.running = null;
      flash.replaceChildren();
      for (const image of pieces.querySelectorAll('.piece')) if (image.walked) { image.walked(); image.walked = null; }
      for (const ghost of ghosts) ghost.remove();
      if (!calm()) {
        for (const { square } of plan.captured) this.burst(square);
        for (const { to } of plan.moves) this.dust(to);
      }
      if (onLand) onLand();
    };
    if (!animations.length) { land(); return; }
    this.running = { animations, land };
    Promise.all(animations.map((a) => a.finished)).then(land, () => {});
    // falls der Browser die Animation anhält (verdeckter Tab), geht trotzdem nichts verloren
    setTimeout(() => { if (this.running && this.running.land === land) this.settle(); }, delay + longest + 400);
  }

  // laufende Bewegung sofort zu Ende bringen (Klick, neuer Zug, Drehen)
  settle() {
    const running = this.running;
    if (!running) return;
    for (const animation of running.animations) { try { animation.finish(); } catch { /* schon fertig */ } }
    running.land();
  }

  // ---------- Jubel und Weinen ----------
  // Alle Figuren der Farbe color jubeln: zuerst der Held auf dem Feld des letzten Zugs, dann als Welle die andern,
  // danach jede in ihrem eigenen Takt. Die Figuren der anderen Farbe weinen dazu (weep), der mattgesetzte König im Liegen.
  // cheer: false = niemand jubelt, es wird nur geweint (eigene Niederlage: Der Gegner lacht einen nicht aus).
  // Nach free ms ruft das Brett onFree (Zeit fürs Schlussfenster) und es geht ruhiger weiter, nach limit ms stehen alle
  // wieder. Wird vorher abgebrochen (stopCelebrating: neue Stellung, Drehen, Klick aufs Brett, Bewegung aus, verdeckter
  // Tab), kommt onFree gleich danach.
  // Ergebnis: true, wenn gejubelt oder geweint wird; false, wenn nicht (Bewegung aus, Brett nicht zu sehen) – dann kommt onFree nie.
  celebrate(color, onFree = null, { free = CHEER_FREE, limit = CHEER_LIMIT, cheer = true, weep = true } = {}) {
    this.stopCelebrating();
    this.settle();
    if (calm() || typeof requestAnimationFrame !== 'function' || document.hidden || !this.svg.getClientRects().length) return false;
    const side = (who) => [...this.pieces].filter(([, piece]) => piece.color === who).map(([square, piece]) => ({ square, type: piece.type }));
    const cast = [
      ...(cheer ? cheerPlan(side(color), this.marks.last[1], (square) => this.xy(square).map((value) => value / 100)) : []).map((item) => ({ ...item, sad: false })),
      ...(weep ? weepPlan(side(color === 'w' ? 'b' : 'w'), this.marks.mate) : []).map((item) => ({ ...item, sad: true })),
    ].map((item) => ({ ...item, image: this.layers.pieces.querySelector(`.piece:not(.ghost)[data-square="${item.square}"]`), at: 0, len: item.period, quiet: false, air: false, on: false, over: false, key: '' }))
      .filter((unit) => unit.image);
    if (!cast.length) return false;
    const party = { cast, color, started: performance.now(), drawn: 0, count: 0, frameId: 0, timer: 0, onFree, bits: [] };
    this.party = party;
    this.svg.classList.add('cheering');
    party.timer = setTimeout(() => { party.onFree = null; if (onFree) onFree(); }, free);
    if (cheer) this.confetti(party);
    // ein einziger Takt für alle; gezeichnet wird höchstens 30-mal je Sekunde und nur, was sich geändert hat
    const step = (now) => {
      if (this.party !== party) return;
      party.frameId = requestAnimationFrame(step);
      if (now - party.drawn < 30) return;
      party.drawn = now;
      if (calm() || (party.count++ % 15 === 0 && !this.svg.getClientRects().length)) { this.stopCelebrating(); return; }
      const t = now - party.started, quiet = t >= free;
      let busy = false;
      for (const unit of cast) {
        if (unit.over) continue;
        if (!unit.image.isConnected) { this.stopCelebrating(); return; }       // das Brett wurde neu gezeichnet
        const local = t - unit.delay;
        busy = true;
        if (local < 0) continue;
        unit.on = true;
        // neuer Hüpfer (oder neues Weinen): im ruhigen Teil mit Pause; nach der Zeit keiner mehr, wer gerade in der Luft
        // ist, landet noch
        if (t >= limit && (unit.sad || local >= unit.at + unit.period)) unit.over = true;      // Weinen hört sofort auf
        while (!unit.over && local >= unit.at + unit.len) {
          unit.at += unit.len;
          unit.quiet = quiet;
          unit.len = unit.period * (quiet ? (unit.sad ? WEEP_REST : CHEER_REST) : 1);
        }
        if (unit.sad) { this.weepPose(unit, unit.over ? null : weepAt(unit.type, (local - unit.at) / unit.period, unit.down), puddleAt(local)); continue; }
        if (unit.over) { this.cheerPose(unit, null); continue; }
        const pose = cheerAt(unit.type, (local - unit.at) / unit.period, unit.quiet);
        if (pose.air !== unit.air) { unit.air = pose.air; this.cheerBeat(unit, pose.air, unit.quiet); }
        this.cheerPose(unit, pose);
      }
      if (!busy) this.stopCelebrating();
    };
    party.frameId = requestAnimationFrame(step);
    return true;
  }

  // Jubel und Weinen sofort beenden: jede Figur steht wieder ruhig auf ihrem Feld, Tränen und Pfützen sind weg.
  // Ein Tanz hört mit auf.
  stopCelebrating() {
    this.stopDancing();
    const party = this.party;
    if (!party) return;
    this.party = null;
    cancelAnimationFrame(party.frameId);
    clearTimeout(party.timer);
    this.svg.classList.remove('cheering');
    for (const unit of party.cast) if (unit.on) { if (unit.sad) this.weepPose(unit, null); else this.cheerPose(unit, null); }
    for (const bit of party.bits) bit.remove();
    if (party.onFree) setTimeout(party.onFree, 0);
  }

  // ---------- Tanz auf Knopfdruck ----------
  // Alle Figuren tanzen im Takt (dance.js) und stehen danach wieder genau auf ihrem Feld; Stellung, Auswahl und Pfeile
  // bleiben, wie sie sind. cast: Ergebnis von dancePlan; track: das Stück; clock(): Sekunden seit dem ersten Schlag (die
  // Musik gibt den Takt an); still(): false = sofort aufhören; onEnd(): danach, auch nach einem Abbruch. Abgebrochen wird
  // wie der Jubel (stopCelebrating): neue Stellung, Drehen, Klick aufs Brett, Bewegung aus, verdeckter Tab.
  // Zurück: true, wenn getanzt wird.
  dance(cast, track, clock, { still = () => true, onEnd = null } = {}) {
    this.stopCelebrating();
    this.settle();
    if (calm() || this.drag || typeof requestAnimationFrame !== 'function' || document.hidden || !this.svg.getClientRects().length) return false;
    const units = cast.map((item) => ({ ...item, image: this.layers.pieces.querySelector(`.piece:not(.ghost)[data-square="${item.square}"]`), key: '', thud: -1 })).filter((unit) => unit.image);
    if (!units.length) return false;
    const rave = { units, frameId: 0, timer: 0, count: 0, onEnd }, keep = beatKeeper(track);
    this.rave = rave;
    this.svg.classList.add('dancing');
    // ein einziger Takt für alle; gezeichnet wird nur, was sich geändert hat, also höchstens einmal je Bild (dance.js: STEPS je Schlag)
    const step = () => {
      if (this.rave !== rave) return;
      rave.frameId = requestAnimationFrame(step);
      const beat = (clock() * track.bpm) / 60;
      if (calm() || !still() || beat >= track.beats + track.tail || (rave.count++ % 15 === 0 && !this.svg.getClientRects().length) || units.some((unit) => !unit.image.isConnected)) { this.stopDancing(); return; }
      const at = keep(beat, performance.now()), n = Math.floor(at + 1e-6);      // nie zurück und nie schneller als der Takt; n: ganzer Schlag (Staub)
      for (const unit of units) this.dancePose(unit, danceAt(unit.type, at, track, unit), n);
    };
    rave.frameId = requestAnimationFrame(step);
    // hält der Browser die Bilder an, ist trotzdem nach der Länge des Stücks Schluss
    rave.timer = setTimeout(() => { if (this.rave === rave) this.stopDancing(); }, ((track.beats + track.tail) * 60000) / track.bpm + 1500);
    return true;
  }

  // Tanz sofort beenden: Die Figuren werden neu aufs Brett gestellt, jede genau auf ihr Feld
  stopDancing() {
    const rave = this.rave;
    if (!rave) return;
    this.rave = null;
    cancelAnimationFrame(rave.frameId);
    clearTimeout(rave.timer);
    this.svg.classList.remove('dancing');
    this.drawPieces();
    if (rave.onEnd) rave.onEnd();
  }

  // eine tanzende Figur zeichnen (pose aus danceAt): Die Bilder dazu hat nur das Pixel-Brett
  dancePose() {}

  // eine jubelnde Figur zeichnen (pose aus cheerAt; null = wieder in Ruhe). Klassisch: hüpfen, in die Knie gehen und
  // sich beim Schwung leicht neigen – der Turm bleibt dabei gerade
  cheerPose(unit, pose) {
    const J = ANIM.jubel, lift = pose ? Math.round(pose.lift * 100) : 0, stiff = unit.type === 'r';
    const tilt = !pose || stiff ? 0 : pose.frame === J[2] ? 6 : pose.frame === J[3] ? -6 : 0, duck = pose && pose.frame === J[0] && !lift;
    const key = `${lift}/${tilt}/${duck}`;
    if (unit.key === key) return;
    unit.key = key;
    unit.image.style.transform = lift || tilt || duck ? `translateY(${-lift}px) rotate(${tilt}deg)${duck ? ' scale(1.06, 0.9)' : ''}` : '';
  }

  // eine weinende Figur zeichnen (frame aus weepAt; null = wieder in Ruhe; puddle = Stufe der Pfütze aus puddleAt): Die
  // Bilder dazu hat nur das Pixel-Brett
  weepPose() {}

  // Absprung (up) oder Aufsetzen einer jubelnden Figur: schwere Figuren setzen im freien Jubel mit Staub auf
  cheerBeat(unit, up, quiet) {
    if (!up && !quiet && CHEER[unit.type].dust) this.dust(unit.square, 6);
  }

  // goldenes Konfetti rieselt einmal übers Brett: wenige kleine Stücke, nach gut zwei Sekunden ist es weg
  confetti(party) {
    const layer = this.layers.fx;
    if (typeof layer.animate !== 'function') return;
    for (let i = 0; i < 26; i++) {
      const size = i % 3 ? 8 : 12, x = 16 + ((i * 139) % 760), fall = 240 + ((i * 97) % 330), drift = ((i * 53) % 90) - 45;
      const bit = el('rect', { x, y: -14, width: size, height: i % 2 ? size : size / 2, class: `confetti c${i % 4}` }, layer);
      party.bits.push(bit);
      play(bit, [
        { transform: 'translate(0px, 0px)', opacity: 1 },
        { transform: `translate(${drift}px, ${fall * 0.5}px)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${-drift * 0.4}px, ${fall * 0.85}px)`, opacity: 1, offset: 0.82 },
        { transform: `translate(0px, ${fall}px)`, opacity: 0 },
      ], { duration: 1500 + ((i * 71) % 900), delay: 120 + ((i * 113) % 800), easing: `steps(${CONFETTI_STEPS}, end)`, fill: 'both' }).onfinish = () => bit.remove();
    }
  }

  // kleine Teilchen in der Effekt-Ebene; sie räumen sich selbst weg
  particles(count, make) {
    if (typeof this.layers.fx.animate !== 'function') return;
    for (let i = 0; i < count; i++) {
      const { attrs, frames, duration } = make(i);
      const dot = el('rect', attrs, this.layers.fx);
      play(dot, frames, { duration, easing: `steps(${PARTICLE_STEPS}, end)`, fill: 'both' }).onfinish = () => dot.remove();
    }
  }

  // Schlag: Funken fliegen vom Feld weg
  burst(square) {
    const [x, y] = this.xy(square);
    this.particles(10, (i) => {
      const angle = (i / 10) * Math.PI * 2 + 0.3, reach = 30 + (i % 3) * 16, size = i % 2 ? 8 : 12;
      return {
        attrs: { x: x + 50 - size / 2, y: y + 50 - size / 2, width: size, height: size, class: `spark s${i % 3}` },
        frames: [{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach - 8}px)`, opacity: 1, offset: 0.7 }, { transform: `translate(${Math.cos(angle) * reach * 1.2}px, ${Math.sin(angle) * reach + 14}px)`, opacity: 0 }],
        duration: 420,
      };
    });
  }

  // Aufsetzen: etwas Staub links und rechts vom Fuss
  dust(square) {
    const [x, y] = this.xy(square);
    this.particles(4, (i) => {
      const side = i < 2 ? -1 : 1, far = 18 + (i % 2) * 14;
      return {
        attrs: { x: x + 46 + side * 22, y: y + 82, width: 8, height: 8, class: 'dust' },
        frames: [{ transform: 'translate(0px, 0px)', opacity: 0.9 }, { transform: `translate(${side * far}px, ${-6 - (i % 2) * 6}px)`, opacity: 0 }],
        duration: 300,
      };
    });
  }

  // ---------- Bedienung ----------
  select(square) {
    this.selected = square;
    this.preselected = null;
    this.drawMarks();
    this.options.onSelect(square);
  }

  down(event) {
    if (event.button || (this.drag && event.pointerId !== this.drag.id)) return;   // ein zweiter Finger stört das Ziehen nicht
    this.stopCelebrating();
    this.settle();
    this.pushed = null;                          // eine eingeklemmte Figur, die man trotzdem ziehen will
    const square = this.squareAt(event);
    if (!square || this.options.onSquare?.(square)) return;
    const targets = this.selected ? this.options.movesFrom(this.selected) : [];
    const target = targets.find((t) => t.to === square);
    if (target && target.own) {
      const from = this.selected;
      this.selected = null;
      this.options.onMove(from, square);
      return;
    }
    // daneben: leeres Feld oder Figur des Gegners (eine eigene Figur wechselt nur die Auswahl)
    const from = this.selected, missed = from && this.pieces.get(square)?.color !== this.pieces.get(from)?.color;
    if (!this.pieces.has(square)) { if (from) { this.select(null); if (missed) this.options.onMiss?.(from, square, false); } return; }
    // eine von selbst gewählte Figur (preselected) gilt beim ersten Klick als neu angewählt
    const again = this.selected === square && this.preselected !== square;
    if (!again) { this.select(square); if (missed) this.options.onMiss?.(from, square, false); }
    // ziehen darf man nur Figuren, die jetzt einen eigenen Zug haben
    if (!this.options.movesFrom(square).some((t) => t.own)) { if (again) this.select(null); else if (!missed) this.options.onStuck?.(square); this.pushed = { square, id: event.pointerId }; return; }
    event.preventDefault();
    this.svg.setPointerCapture(event.pointerId);
    this.drag = { square, again, id: event.pointerId, x: event.clientX, y: event.clientY, image: null };
  }

  move(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.image) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.image = this.layers.pieces.querySelector(`[data-square="${drag.square}"]`);
      drag.image.classList.remove('is-selected');
      this.layers.drag.append(drag.image);
      this.svg.classList.add('dragging');
    }
    this.dragTo(drag.image, ...this.point(event));
    // Feld unter dem Zeiger zeigen, wenn die Figur dort hin darf
    const over = this.squareAt(event);
    if (over === drag.over) return;
    drag.over = over;
    this.layers.flash.replaceChildren();
    if (over && this.options.movesFrom(drag.square).some((t) => t.to === over && t.own)) {
      const [ox, oy] = this.xy(over);
      el('rect', { x: ox + 3, y: oy + 3, width: 94, height: 94, class: 'mark-drop' }, this.layers.flash);
    }
  }

  // die gezogene Figur hängt mit ihrer Mitte am Zeiger (x, y in Einheiten des Bretts)
  dragTo(image, x, y) {
    image.setAttribute('x', x - Number(image.getAttribute('width')) / 2);
    image.setAttribute('y', y - Number(image.getAttribute('height')) * 0.55);
  }

  up(event) {
    const drag = this.drag, pushed = this.pushed;
    if (pushed && event.pointerId === pushed.id) {
      const to = this.squareAt(event);
      this.pushed = null;
      if (to && to !== pushed.square) this.options.onMiss?.(pushed.square, to, true);
      return;
    }
    if (!drag || event.pointerId !== drag.id) return;
    const square = this.squareAt(event);
    const moved = Boolean(drag.image);
    this.endDrag();
    if (!moved) { if (drag.again) this.select(null); return; }
    const target = this.options.movesFrom(drag.square).find((t) => t.to === square && t.own);
    // gezogen: die Figur steht schon da und setzt nur noch auf (kein zweiter Weg vom Startfeld)
    if (target) { this.selected = null; this.dropped = true; this.options.onMove(drag.square, square); this.dropped = false; } else if (square && square !== drag.square) this.options.onMiss?.(drag.square, square, true);
  }

  endDrag() {
    const lifted = this.drag?.image;
    if (this.drag) this.layers.flash.replaceChildren();
    this.drag = null;
    this.layers.drag.replaceChildren();
    if (lifted) this.drawPieces();              // die angehobene Figur steht wieder auf ihrem Feld, auch nach einem Abbruch
    this.svg.classList.remove('dragging');
  }
}
