// „Angriff und Deckung zeigen“ (Haken neben „Fehler erklären“, Taste I): Maus über einer Figur, und das Brett zeigt, wohin sie ziehen kann,
// wen sie schlägt, wer sie angreift, wer sie deckt und wen sie deckt. Gerechnet wird in relations.js, einmal nach jedem Zug für alle Figuren
// (relation-memo.js), die Sätze kommen aus relation-words.js; hier wird nur gezeichnet und bedient. Nichts davon wird gesprochen.
// Auf dem Brett: Rauten und Eckklammern wie bei der gewählten Figur, dazu Linien: roter Pfeil = greift an, volle Linie = deckt die Figur,
// gepunktete Linie = wird von ihr gedeckt. Linien lassen die Zugrauten frei, Springer gehen ums Eck, Nachbarn bekommen keine (dort genügt das Zeichen).
// Gezeigt wird sofort, sobald die Maus auf einer Figur ist; nur wenn sie schnell über das Brett fliegt, erst wo sie langsamer wird (RUSH).
// Die Zeichen auf dem Brett gehen 120 ms nach dem Verlassen weg; der Text der Figur bleibt noch KEEP_MS in der Tafel stehen. Fährt die Maus
// in dieser Zeit auf die Tafel, kommen die Zeichen zurück und bleiben, solange sie dort ist. Auf dem Weg dorthin fährt sie oft über andere
// Figuren: In der Tafel steht dann wieder die, auf der sie zuletzt geruht hat (rested); die Zeichen der gestreiften gehen dabei sofort weg. Nach einem Zug steht der alte Text blass da,
// bis klar ist, was unter der Maus steht. Ist die Partie zu Ende (matt, patt), wird nichts gezeigt.
// HoverView zeichnet in zwei eigene Ebenen des Bretts (unter und über den Figuren, wie Marks in why-show.js) und meldet über onChange,
// was gerade gilt; HoverPanel schreibt daraus den Text in die Tafel „Erklärung“. Ausgeschaltet gibt es weder Ebenen noch Takt, und am
// Brett hört niemand mit.
// Zeichen (ICONS) und Linien sind glatt gezeichnet wie die Hilfspfeile des Bretts: wenige Formen mit runden Ecken und Enden und einem
// gleich dicken dunklen Rand. Das Mass der Zeichen ist ein Raster: 1 Einheit = 3 Einheiten des Bretts (ein Feld = 100).
import { t } from './lang.js';
import { el } from './board.js';
import { RelationMemo } from './relation-memo.js';
import { relationWords, landingWords } from './relation-words.js';

export const HIDE_MS = 120, KEEP_MS = 3000, DIM_MS = 500;      // DIM_MS: so lange steht nach einem Zug der alte Text blass da, dann gilt wieder die Erklärung
const TICK_MS = 30;                      // so oft wird nachgesehen, ob ein Zug läuft, gezogen wird oder etwas anderes das Brett braucht
// RUSH: So schnell (Felder je Sekunde) fliegt die Maus nur vorbei, das flackerte bloss. Bleibt sie danach plötzlich stehen, gilt nach RUSH_MS doch, wo sie steht
export const RUSH = 14, RUSH_MS = 40;
const TRAIL_MS = 30;                   // über diese Zeit wird das Tempo gemessen
export const REST_MS = 150, REST_ZONE = 0.15;      // so lange in einem so kleinen Umkreis (in Feldern): Die Maus ruht
const DOT = 3;                         // eine Einheit der Zeichen in Einheiten des Bretts
const CUT_MAX = 48, CUT_GAP = 4;      // Text der Tafel über der Nachbartafel: So hohe Zeilen deckt er noch ganz zu, mit so viel Luft darunter

// w, h: Platz des Zeichens samt dem dunklen Rand (eine Einheit rundherum); die Formen selbst bleiben zwischen 1 und w − 1 bzw. h − 1.
// Teile: [Farbe (hover.css .hv-c-…), Pfad, Strichbreite]. Ohne Breite eine Fläche, mit Breite eine Linie mit runden Enden.
// a = Farbe nach Ton (gut, Achtung, schlecht), k = dunkel. „+“ vor der Farbe: liegt auf einer Fläche und bekommt keinen eigenen Rand
export const ICONS = {
  // Schwert: Klinge nach rechts oben mit hellem Grat, Parierstange quer, Griff links unten
  sword: { w: 12, h: 12, parts: [['b', 'M4 8L2.1 9.9', 1.6], ['r', 'M11 1V3.2L6.4 7.8L4.2 5.6L8.8 1Z'], ['g', 'M2.9 4.9L7.1 9.1', 1.6], ['+w', 'M9.7 2.1L5.6 6.2', 0.7]] },
  // Schild mit hellem Kreuz
  shield: { w: 11, h: 12, parts: [['t', 'M1 1H10V6.2Q10 9.6 5.5 11Q1 9.6 1 6.2Z'], ['+w', 'M5.5 1.8V10M1.9 4.4H9.1', 0.9]] },
  // derselbe Schild, nur der Umriss
  outline: { w: 11, h: 12, parts: [['o', 'M1.9 1.9H9.1V6.1Q9.1 8.9 5.5 10.1Q1.9 8.9 1.9 6.1Z', 1.8]] },
  // Kette: zwei Ringe, ein Glied dazwischen eingehängt
  chain: { w: 15, h: 8, parts: [['s', 'M1.6 4a2 2.4 0 1 0 4 0a2 2.4 0 1 0-4 0ZM9.4 4a2 2.4 0 1 0 4 0a2 2.4 0 1 0-4 0Z', 1.2], ['e', 'M4.9 4H10.1', 1.8]] },
  // sicher: Haken
  safe: { w: 12, h: 10, parts: [['a', 'M2 5.4L4.7 8L10 2', 2]] },
  // gedeckt: Schild mit Haken
  covered: { w: 11, h: 12, parts: [['a', 'M1 1H10V6.2Q10 9.6 5.5 11Q1 9.6 1 6.2Z'], ['+k', 'M3.1 5.6L5 7.5L8 3.7', 1.3]] },
  // ungedeckt: ein Schild mit Kerbe oben und einem dunklen Riss von oben bis unten
  open: { w: 13, h: 14, parts: [['a', 'M1 1H5.2L6.5 2.8L7.8 1H12V7.2Q12 11.2 6.5 13Q1 11.2 1 7.2Z'], ['+k', 'M6.5 2.8L5.5 5.2L7.3 7.4L5.9 9.8L6.5 12.4', 1]] },
  // Tausch: zwei dicke Pfeile, einer hin, einer zurück
  swap: { w: 14, h: 14, parts: [['a', 'M1.9 4.6H11.6M9.2 2.2L11.6 4.6L9.2 7', 1.8], ['a', 'M12.1 9.4H2.4M4.8 7L2.4 9.4L4.8 11.8', 1.8]] },
  // Vorsicht: Dreieck mit Ausrufezeichen
  care: { w: 13, h: 12, parts: [['a', 'M6.5 1.5L11.7 10.7H1.3Z'], ['+k', 'M6.5 4.9V7.6M6.5 9.3V9.31', 1.3]] },
};
const drawn = new Map();
// Was für ein Zeichen zu zeichnen ist: zuerst der dunkle Rand (alle Flächen in einem Pfad, jede Linie um zwei Einheiten breiter), darauf die
// Farben. → { w, h, nodes: [[Klasse, d, Strichbreite | 0]] }
export function outline(name) {
  if (drawn.has(name)) return drawn.get(name);
  const { w, h, parts } = ICONS[name], rimmed = parts.filter(([tone]) => tone[0] !== '+');
  const solid = rimmed.filter(([, , width]) => !width).map(([, d]) => d).join('');
  const nodes = [
    ...(solid ? [['hv-edge', solid, 0]] : []),
    ...rimmed.filter(([, , width]) => width).map(([, d, width]) => ['hv-edge hv-l', d, width + 2]),
    ...parts.map(([tone, d, width = 0]) => [`hv-c-${tone.replace('+', '')}${width ? ' hv-l' : ''}`, d, width]),
  ];
  const icon = { w, h, nodes };
  drawn.set(name, icon);
  return icon;
}
function paint(name, parent) { for (const [cls, d, width] of outline(name).nodes) el('path', { d, class: cls, ...(width ? { 'stroke-width': width } : {}) }, parent); }
// Zeichen als kleines Bild für die Tafel; name auch 'move' (Raute), 'take' (Eckklammern), 'aim' (gestrichelte Ecken)
// kleine Linie für die Legende: 'attack' (Pfeil), 'defend' (voll), 'guard' (gepunktet); dieselben Klassen wie auf dem Brett
export function lineNode(cls) {
  const head = cls === 'attack', svg = el('svg', { viewBox: '0 0 130 40', class: 'hv-ico-line', 'aria-hidden': 'true' }), group = el('g', { class: `hv-line ${cls}` }, svg);
  stroke(group, { d: `M9 20L${head ? 100 : 104} 20`, head: head ? '122,20 96,7 96,33' : '', neck: head ? 'M92 20L100 20' : '', knob: head ? null : [106, 12, 16] });
  return svg;
}
// Eine Linie in der Reihenfolge, in der sie gemalt wird: dunkler Rand, heller Rand, Farbe; Spitze (Angriff) oder Klotz (Deckung) obenauf.
// shaft: wohin der Schaft kommt (unter den Figuren, wenn kein Weg frei ist); knob: [x, y, Seite]; neck: das Stück Schaft in der Spitze
function stroke(group, { d, head, neck, knob, links = false }, shaft = group) {
  if (d) el('path', { d, class: 'edge' }, shaft);
  if (head) el('polygon', { points: head, class: 'head-edge' }, group);
  if (knob) el('rect', { x: knob[0], y: knob[1], width: knob[2], height: knob[2], rx: 3.5, class: 'knob-edge' }, group);
  if (d) for (const part of ['rim', 'core']) el('path', { d, class: part }, shaft);
  if (d && links) el('path', { d, class: 'links' }, shaft);
  if (head) el('polygon', { points: head, class: 'head' }, group);
  if (neck) el('path', { d: neck, class: 'core' }, group);
  if (knob) el('rect', { x: knob[0], y: knob[1], width: knob[2], height: knob[2], rx: 3.5, class: 'knob' }, group);
}
export function iconNode(name, tone = '') {
  const mini = { move: 1, take: 1, aim: 1 }[name], { w, h } = mini ? { w: 12, h: 12 } : outline(name);
  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: `hv-ico hv-ico-${name}${tone ? ` tone-${tone}` : ''}`, 'aria-hidden': 'true', style: `aspect-ratio: ${w} / ${h}` });
  if (name === 'move') for (const part of ['edge', 'line']) el('polygon', { points: '6,1.5 10.5,6 6,10.5 1.5,6', class: part }, svg);
  else if (mini) for (const part of ['edge', 'line']) el('path', { d: 'M2 5V2H5M7 2H10V5M10 7V10H7M5 10H2V7', class: part, style: 'fill: none' }, svg);
  else paint(name, svg);
  return svg;
}

// Tempo in Feldern je Sekunde; ohne Vorgeschichte (die Maus kommt eben erst oder hat geruht): 0
export function paceOf(trail) {
  const first = trail[0], last = trail[trail.length - 1];
  return trail.length < 2 || last.at <= first.at ? 0 : 1000 * Math.hypot(last.x - first.x, last.y - first.y) / (last.at - first.at);
}

export class HoverView {
  // board: () => das Brett; chess: () => die Stellung; you: () => deine Farbe ('w' | 'b')
  // free: () => false, solange nichts gezeigt werden darf (eine Erklärung hat das Brett, ein Fenster ist offen, die Figuren tanzen)
  // onChange(state | null, live): was in der Tafel steht; live: Es ist auch auf dem Brett zu sehen (dann weichen die Pfeile der besten Züge).
  // state: { key, info, words, selected, preview }; state.stale: nur noch der Text der letzten Figur; state.dim: alter Text, blass, bis die
  // neue Stellung steht; state.blank: nichts
  constructor({ board, chess, you, free = () => true, onChange = () => {} }) {
    Object.assign(this, { board, chess, you, free, onChange });
    this.memo = new RelationMemo({ chess, busy: () => this.isBusy() });
    this.on = false;
    this.epoch = 0;            // zählt die Stellungen
    this.wipe();
    // wo die Maus auf dem Brett ruht, auch solange die Funktion aus ist: Schaltet man sie mit der Taste ein, zeigt sich gleich etwas
    this.rest = null;
    const svg = board().svg, note = (event) => { this.rest = event.pointerType === 'touch' ? null : { clientX: event.clientX, clientY: event.clientY }; };
    for (const type of ['pointermove', 'pointerdown']) svg.addEventListener(type, note, { passive: true });
    svg.addEventListener('pointerleave', () => { this.rest = null; });
  }

  // alles, was sich die Ansicht merkt, auf Anfang
  wipe() {
    this.pointer = null;       // Maus oder Stift über dem Brett: { clientX, clientY }
    this.finger = null;        // Finger, nur solange er eine Figur zieht
    this.shown = null;         // { square, info, words, source: 'hover' | 'select' | 'panel' }
    this.preview = null;       // { to, landing, words }
    this.pending = null;       // { square | null, timer }: was als Nächstes gezeigt wird
    this.held = false;         // die Maus liegt auf der Tafel: nichts wegnehmen
    this.lit = [];             // Felder, die eine Zeile der Tafel aufleuchten lässt
    this.litKind = '';
    this.signature = '';
    this.key = '';
    this.busy = '';            // lief beim letzten Nachsehen ein Zug, galt eine Sperre?
    this.memory = null;        // { square, state, timer }: Text der letzten Figur, der noch in der Tafel steht
    this.settling = false;     // neue Stellung, und noch ist nicht klar, was unter der Maus steht
    this.live = null;          // was gerade auf dem Brett gezeigt wird (Zustand für die Tafel)
    this.lastLive = null;
    this.ended = undefined;    // Partie zu Ende?
    this.trail = [];           // die letzten Orte der Maus: { x, y, at }, für das Tempo
    this.came = true;          // sie kommt eben erst aufs Brett: Das Tempo kennt erst die zweite Meldung
    this.spot = null;          // wo und seit wann sie ruht
    this.rested = null;        // { square, at }: die Figur, auf der sie zuletzt geruht hat
    this.dimTimer = 0;
    this.dimOver = false;
    this.timer = 0;            // der Takt (watch)
  }

  get enabled() { return this.on; }
  set enabled(value) {
    const on = Boolean(value);
    if (on === this.on) return;
    this.on = on;
    if (on) {
      this.listen();
      this.ended = this.chess().isGameOver();
      if (!this.ended) this.memo.warm();
      this.pointer = this.rest;
      this.update();
      return;
    }
    // aus: nichts bleibt zurück, weder am Brett noch im Takt
    this.stop.abort();
    this.memo.stop();
    for (const timer of [this.pending?.timer, this.memory?.timer, this.dimTimer]) clearTimeout(timer);
    clearInterval(this.timer);
    this.under?.remove();
    this.over?.remove();
    this.under = this.over = null;
    this.board().svg.classList.remove('hv-moves-back');
    this.wipe();
    this.tell();
  }

  // am Brett mithören, nur solange die Funktion an ist
  listen() {
    const svg = this.board().svg, signal = (this.stop = new AbortController()).signal;
    this.touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;      // zuletzt mit dem Finger bedient?
    const track = (event) => {
      if (event.pointerType === 'touch') { this.finger = this.board().drag ? { clientX: event.clientX, clientY: event.clientY } : null; if (this.finger) this.update(); return; }
      this.pointer = { clientX: event.clientX, clientY: event.clientY };
      this.follow(event);
      this.update();
    };
    svg.addEventListener('pointermove', track, { signal });
    // vor dem Brett erfahren, wo geklickt wird: Zieht der Klick eine Figur, fragt reset schon nach dem Feld unter der Maus
    svg.addEventListener('pointerdown', (event) => { if (event.pointerType !== 'touch') this.pointer = { clientX: event.clientX, clientY: event.clientY }; }, { capture: true, signal });
    svg.addEventListener('pointerdown', (event) => { this.touch = event.pointerType === 'touch'; if (!this.touch) track(event); }, { signal });
    svg.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') { this.settle(); this.pointer = null; this.trail = []; this.came = true; this.spot = null; this.back(); this.update(); } }, { signal });
    for (const type of ['pointerup', 'pointercancel']) svg.addEventListener(type, () => { this.finger = null; queueMicrotask(() => this.update()); }, { signal });
  }

  // Tempo und Ruhe der Maus; Masse in Feldern, damit es auf jedem Bildschirm gleich gilt
  follow(event) {
    const at = performance.now(), [x, y] = this.board().point(event).map((one) => one / 100);
    this.settle(at);
    if (this.trail.length) this.came = false;
    if (!this.spot || Math.hypot(x - this.spot.x, y - this.spot.y) > REST_ZONE) this.spot = { x, y, at };
    this.trail = [...this.trail.filter((one) => at - one.at <= TRAIL_MS), { x, y, at }];
  }
  get pace() { return paceOf(this.trail); }
  // hat die Maus bis eben auf der gezeigten Figur geruht?
  settle(at = performance.now()) { if (this.spot && at - this.spot.at >= REST_MS && this.shown?.source === 'hover') this.rested = { square: this.shown.square, at }; }
  // die Figur, zu der die Tafel zurückkehrt, wenn die Maus vom Brett geht: die letzte, auf der sie geruht hat, nicht die zuletzt gestreifte
  get anchor() { return this.rested && performance.now() - this.rested.at < KEEP_MS && this.board().pieces.has(this.rested.square) ? this.rested.square : null; }
  // Nur der Text wechselt; die Zeichen kommen erst zurück, wenn die Maus wirklich auf die Tafel fährt (hold)
  back() {
    const { anchor } = this, now = this.shown?.square ?? this.memory?.square;
    if (!anchor || !now || anchor === now || this.shown?.source === 'select' || this.isBusy() || !this.free()) return;
    this.show(anchor, 'hover');
    this.draw();
    this.remember();
    this.shown = null;
    this.draw();
  }

  // Der Takt läuft nur, solange etwas zu sehen oder zu erwarten ist: Maus über dem Brett, Figur gezeigt, Text in der Tafel, neue Stellung.
  // Läuft ein Zug, wird gezogen oder gilt eine Sperre (free), zeigt sich nichts; ist das vorbei, gilt wieder, wo die Maus steht
  watch() {
    if (this.timer || !this.on || !this.needed()) return;
    this.timer = setInterval(() => {
      if (this.stamp() !== this.busy) this.update();
      if (!this.needed()) { clearInterval(this.timer); this.timer = 0; }
    }, TICK_MS);
  }
  needed() { return Boolean(this.pointer || this.finger || this.shown || this.pending || this.memory || this.settling); }
  stamp() { return `${this.isBusy()}|${this.free()}`; }

  // die Maus kommt auf die Tafel oder verlässt sie
  hold(on) {
    this.held = on;
    if (!this.on) return;
    const board = this.board(), memory = this.memory;
    if (on && !this.shown && memory && !this.isBusy() && this.free() && !board.selected && board.pieces.has(memory.square)) this.show(memory.square, 'panel');
    else if (!on && this.shown?.source === 'panel') { this.remember(); this.shown = null; }
    this.update();
  }
  // die Zeichen gehen vom Brett, der Text bleibt noch eine Weile in der Tafel
  remember() {
    if (!this.shown || !this.live) return;
    clearTimeout(this.memory?.timer);
    this.memory = { square: this.shown.square, state: this.live, timer: setTimeout(() => { this.memory = null; this.tell(); }, KEEP_MS) };
  }
  forget() { clearTimeout(this.memory?.timer); this.memory = null; }
  // die Tafel braucht ihren Platz für etwas anderes (Legende): Der stehengebliebene Text und eine von ihr zurückgeholte Figur gehen weg
  dismiss() { this.forget(); this.rested = null; if (this.shown?.source === 'panel') this.shown = null; this.update(); }
  // eine Zeile der Tafel liegt unter der Maus: Ihre Felder leuchten auf, ihre Linien und Zeichen bleiben, die der anderen Zeilen treten zurück
  highlight(squares, kind = '') { if (!this.on) return; this.lit = squares || []; this.litKind = squares ? kind : ''; this.draw(); }
  // das Brett hat eine Figur gewählt oder die Wahl aufgehoben (options.onSelect)
  select() { this.update(); }
  // neue Stellung, gedrehtes Brett, andere Partie: alles weg; steht die Maus noch auf einer Figur, kommt es danach neu
  reset() {
    if (!this.on) return;
    this.epoch++;
    this.cancel();
    this.forget();
    this.rested = null;
    this.ended = this.chess().isGameOver();
    if (this.ended) this.memo.stop(); else this.memo.warm();
    this.settling = true;
    if (!this.dimTimer && !this.dimOver) this.dimTimer = setTimeout(() => { this.dimTimer = 0; this.dimOver = true; this.tell(); }, DIM_MS);
    this.shown = null;
    this.preview = null;
    this.lit = [];
    this.told = undefined;
    this.draw();
    this.update();
  }

  isBusy() { const board = this.board(); return Boolean(board.running || board.drag?.image); }
  cancel() { clearTimeout(this.pending?.timer); this.pending = null; }

  show(square, source) {
    this.ended ??= this.chess().isGameOver();
    const info = this.ended ? null : this.memo.piece(square);
    this.forget();
    if (!info || info.over) { this.shown = null; return; }
    this.shown = { square, source, info, words: relationWords(info, this.you()) };
  }

  // Was soll jetzt zu sehen sein? Wird bei jeder Bewegung der Maus, jeder Wahl und jedem Ende eines Zugs gefragt
  update() {
    if (!this.on) return;
    const board = this.board(), busy = this.isBusy(), free = this.free(), dragging = Boolean(board.drag?.image);
    this.busy = `${busy}|${free}`;
    // eine Sperre gilt: Alles verschwindet sofort, auch der Text in der Tafel
    if (!free) { this.cancel(); this.forget(); this.rested = null; this.shown = null; this.preview = null; this.settling = false; return this.draw(); }
    const at = this.pointer || this.finger, over = at ? board.squareAt(at) : null;
    const selected = board.selected && board.pieces.has(board.selected) ? board.selected : null;
    if (selected) {
      this.settling = false;
      this.rested = null;
      this.cancel();
      if (this.shown?.square !== selected || this.shown.source !== 'select') this.memo.aim(selected);      // die Zielfelder im Voraus: Gleich fährt die Maus dorthin
      if (this.shown?.square !== selected) this.show(selected, 'select'); else this.shown.source = 'select';
      if (!this.shown) return this.draw();
      // Vorschau aufs Zielfeld, auch beim Ziehen: was der Figur dort geschähe
      const { info } = this.shown, goes = info.turn && info.color === this.you() && over && over !== selected && (info.moves.includes(over) || info.takes.some(({ to }) => to === over));
      if (!goes) this.preview = null;
      else if (this.preview?.to !== over) { const land = this.memo.landing(selected, over); this.preview = land && { to: over, landing: land, words: landingWords(land) }; }
      return this.draw();
    }
    this.preview = null;
    this.ended ??= this.chess().isGameOver();
    const wanted = !busy && !this.ended && over && board.pieces.has(over) ? over : null;
    // die Tafel hat die letzte Figur zurückgeholt: Sie bleibt, solange die Maus dort ist
    if (this.shown?.source === 'panel') { if (this.held && !busy && board.pieces.has(this.shown.square)) return this.draw(); this.shown = null; }
    // neue Stellung, der Zug ist angekommen: Jetzt ist klar, was unter der Maus steht, also gleich zeigen
    if (this.settling && !busy) {
      this.settling = false;
      if (wanted) { this.cancel(); this.show(wanted, 'hover'); if (this.shown) return this.draw(); }
    }
    // die Wahl ist eben aufgehoben: Es bleibt nur stehen, wenn die Maus noch auf der Figur liegt
    if (this.shown?.source === 'select') { if (wanted === this.shown.square) this.shown.source = 'hover'; else this.shown = null; }
    if (this.shown && busy) this.shown = null;
    if (wanted === (this.shown?.square ?? null)) { this.cancel(); return this.draw(); }
    // auf einer Figur: sofort, ausser die Maus fliegt vorbei. Der Wecker holt es nach, wenn sie danach ohne weitere Meldung stehen bleibt
    if (wanted && !this.came && this.pace < RUSH) { this.cancel(); this.show(wanted, 'hover'); return this.draw(); }
    if (this.pending?.square === wanted) { if (!wanted) return this.draw(); clearTimeout(this.pending.timer); } else this.cancel();
    this.pending = { square: wanted, timer: setTimeout(() => {
      this.pending = null;
      if (wanted) { this.trail = []; this.came = false; return this.update(); }
      if (this.held) return this.tell();
      this.remember();
      this.shown = null;
      this.draw();
    }, wanted ? RUSH_MS : HIDE_MS) };
    this.draw();
  }

  // ---------- Zeichnen ----------
  layers() {
    const board = this.board();
    if (this.under?.isConnected && this.drawnOn === board) return;
    this.under?.remove();
    this.over?.remove();
    this.drawnOn = board;
    this.under = el('g', { class: 'layer-hover under' });
    this.over = el('g', { class: 'layer-hover over' });
    board.svg.insertBefore(this.under, board.layers.pieces);
    board.svg.insertBefore(this.over, board.layers.drag);
  }

  centre(square) { return this.board().xy(square).map((value) => value + 50); }

  // ---------- Linien: zuerst wünschen (line), dann Wege vergeben und Formen rechnen (routes), am Schluss zeichnen (strokes) ----------
  // cls: 'attack' (Pfeil), 'attack pin', 'defend' (deckt die Figur: voll, Klotz am Ziel), 'guard' (wird gedeckt: gepunktet, hohler Klotz am Ziel)
  // head: Pfeilspitze am Ziel; shift: seitlich versetzt (zwei Linien nebeneinander, wenn sich zwei gegenseitig decken); kind: Zeile der Tafel
  line(from, to, cls, options = {}) { this.queue.push({ from, to, cls, ...options }); }

  // Wege über die Feldmitten, in der Reihenfolge der Wünsche (das Wichtigste zuerst). Gerade Linien zuerst; danach die Springer: gerade,
  // wenn sie dabei keine Figur streifen, sonst ums Eck (zwei Felder, dann eins, oder umgekehrt), wo keine Figur steht und noch keine Linie
  // läuft. Enden zwei Linien am selben Feld fast aus derselben Richtung, nimmt der Springer den anderen Weg (zwei Spitzen bleiben zwei).
  // Ist nichts frei, läuft die gerade Linie unter den Figuren durch (under); Spitze und Klotz bleiben oben.
  routes() {
    const board = this.board(), idx = (square) => [square.charCodeAt(0) - 97, +square[1] - 1], name = (x, y) => 'abcdefgh'[x] + (y + 1);
    const steps = new Set(), ports = new Map(), COS = 0.83;      // 0.83: weniger als etwa 34° auseinander
    const dir = (a, b) => { const [ax, ay] = this.centre(a), [bx, by] = this.centre(b), far = Math.hypot(bx - ax, by - ay); return [(bx - ax) / far, (by - ay) / far]; };
    const clash = (square, d) => (ports.get(square) || []).some(([x, y]) => x * d[0] + y * d[1] > COS);
    const open = (square, d) => { if (!ports.has(square)) ports.set(square, []); ports.get(square).push(d); };
    // die Schritte von Feld zu Feld auf einem Weg (nur gerade und schräge Stücke; der gerade Springersprung hat keine)
    const walk = (way) => {
      const list = [];
      for (let i = 1; i < way.length; i++) {
        const [ax, ay] = idx(way[i - 1]), [bx, by] = idx(way[i]), dx = bx - ax, dy = by - ay;
        if (dx && dy && Math.abs(dx) !== Math.abs(dy)) continue;
        for (let n = 0; n < Math.max(Math.abs(dx), Math.abs(dy)); n++) list.push([name(ax + Math.sign(dx) * n, ay + Math.sign(dy) * n), name(ax + Math.sign(dx) * (n + 1), ay + Math.sign(dy) * (n + 1))].sort().join(''));
      }
      return list;
    };
    const take = (want, way, under = false) => {
      Object.assign(want, { way, under });
      for (const one of walk(way)) steps.add(one);
      open(way[0], dir(way[0], way[1]));
      open(way[way.length - 1], dir(way[way.length - 1], way[way.length - 2]));
    };
    const jump = ({ from, to }) => { const [fx, fy] = idx(from), [tx, ty] = idx(to); return Math.abs((tx - fx) * (ty - fy)) === 2; };
    for (const want of this.queue) if (!jump(want)) take(want, [want.from, want.to]);
    for (const want of this.queue) if (jump(want)) {
      const { from, to } = want, [fx, fy] = idx(from), [tx, ty] = idx(to), sx = Math.sign(tx - fx), sy = Math.sign(ty - fy), wide = Math.abs(tx - fx) === 2;
      const grazed = wide ? [[fx + sx, fy], [fx + sx, fy + sy]] : [[fx, fy + sy], [fx + sx, fy + sy]];
      const longFirst = wide ? [[fx + sx, fy], [fx + 2 * sx, fy]] : [[fx, fy + sy], [fx, fy + 2 * sy]];      // das Eck ist das zweite Feld
      const shortFirst = wide ? [[fx, fy + sy], [fx + sx, fy + sy]] : [[fx + sx, fy], [fx + sx, fy + sy]];      // das Eck ist das erste Feld
      const empty = (list) => list.every(([x, y]) => !board.pieces.has(name(x, y))), unused = (way) => walk(way).every((one) => !steps.has(one));
      const all = [[[from, to], grazed], [[from, name(...longFirst[1]), to], longFirst], [[from, name(...shortFirst[0]), to], shortFirst]];
      const options = all.filter(([way, over]) => empty(over) && unused(way)).map(([way]) => way);
      const calm = (way) => !clash(way[0], dir(way[0], way[1])) && !clash(to, dir(to, way[way.length - 2]));
      // 1. frei und kein Ende liegt auf einem anderen  2. dasselbe unter den Figuren durch (Eckfeld leer)  3. frei  4. gerade unter den Figuren durch
      const clear = options.find(calm), below = clear ? null : all.map(([way]) => way).find((way) => unused(way) && calm(way) && (way.length === 2 || !board.pieces.has(way[1])));      // nie über ein besetztes Eckfeld: Dort schiene die Linie zu enden
      if (clear) take(want, clear); else if (below) take(want, below, true);
      else {
        // bleibt nur die Gerade, und ihr Ende läge auf einem anderen: ein Stück zur Seite rücken, weg vom anderen Ende
        const way = options[0] || [from, to], back = dir(to, way[way.length - 2]), out = dir(from, way[1]);
        // nur wenn alle nahen Enden auf derselben Seite liegen (zwischen zweien hilft Rücken nicht); zwei, die sich gegenseitig decken, sind schon versetzt
        const side = ([x, y]) => Math.sign(back[1] * x - back[0] * y);      // (back[1], -back[0]) ist die Seite, auf die ein positiver Versatz rückt
        const sides = new Set([...(ports.get(to) || []).filter(([x, y]) => x * back[0] + y * back[1] > COS).map(side), ...(ports.get(from) || []).filter(([x, y]) => x * out[0] + y * out[1] > COS).map(side)]);
        sides.delete(0);
        if (!want.shift && way.length === 2 && sides.size === 1) want.shift = -12 * [...sides][0];
        take(want, way, !options.length);
      }
    }
    this.heads = []; this.knobs = []; this.stubs = [];
    for (const want of this.queue) {
      const shape = want.shape = this.shape(want);
      if (shape.head) this.heads.push(shape.head);
      if (shape.knob) this.knobs.push(shape.knob);
      this.stubs.push(...shape.stubs);
    }
  }

  // Form einer Linie: an beiden Enden gekürzt, damit die Figuren frei bleiben; um Zugrauten auf dem Weg bleibt eine Lücke.
  // → { d: Schaft, head: Ecken der Spitze | null, neck: Stück des Schafts in der Spitze (er geht ohne Naht in sie über) | '',
  //     knob: [x0, y0, x1, y1] | null, stubs: Punkte nahe den Enden (für die Ecke der Zeichen) }
  shape({ way, head = false, start = 30, end = head ? 32 : 30, shift = 0 }) {
    let pts = way.map((square) => this.centre(square));
    if (shift && pts.length === 2) { const [[ax, ay], [bx, by]] = pts, far = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / far * shift, ny = (bx - ax) / far * shift; pts = pts.map(([x, y]) => [x + nx, y + ny]); }
    const legs = pts.slice(1).map((p, i) => { const a = pts[i], length = Math.hypot(p[0] - a[0], p[1] - a[1]); return { a, length, ux: (p[0] - a[0]) / length, uy: (p[1] - a[1]) / length }; });
    const total = legs.reduce((sum, leg) => sum + leg.length, 0), last = legs[legs.length - 1], reach = head ? 22 : 0;
    const at = (s) => { for (const leg of legs) { if (s <= leg.length + 0.01) return [leg.a[0] + leg.ux * s, leg.a[1] + leg.uy * s]; s -= leg.length; } return pts[pts.length - 1]; };
    const tip = at(total - end), base = [tip[0] - last.ux * reach, tip[1] - last.uy * reach];
    // Stücke der Linie (Bogenlänge von … bis): der ganze Schaft, minus die Lücken um die Rauten
    const stop = total - end - reach + (head ? 4 : 0);
    let parts = [[start, stop]].filter(([a, b]) => b - a >= 4), run = 0;
    for (const leg of legs) {
      for (const [gx, gy] of this.gaps) {
        const along = (gx - leg.a[0]) * leg.ux + (gy - leg.a[1]) * leg.uy, off = Math.abs((gx - leg.a[0]) * leg.uy - (gy - leg.a[1]) * leg.ux);
        if (off > 20 || along < -1 || along > leg.length + 1) continue;
        const from = run + along - 26, to = run + along + 26;
        parts = parts.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b]] : [[a, from], [to, b]])).filter(([a, b]) => b - a >= 8);
      }
      run += leg.length;
    }
    // ein Stück kann ums Eck gehen: die Ecke als Punkt mitnehmen
    const corners = []; { let s = 0; for (const leg of legs.slice(0, -1)) { s += leg.length; corners.push(s); } }
    const fmt = (p) => p.map((v) => v.toFixed(1)).join(' ');
    const d = parts.map(([a, b]) => `M${fmt(at(a))}${corners.filter((c) => c > a && c < b).map((c) => `L${fmt(at(c))}`).join('')}L${fmt(at(b))}`).join('');
    return {
      d,
      head: head ? [tip, [base[0] - last.uy * 12, base[1] + last.ux * 12], [base[0] + last.uy * 12, base[1] - last.ux * 12]] : null,
      neck: head && parts.some(([, b]) => b === stop) ? `M${fmt(at(stop - 8))}L${fmt(at(stop))}` : '',
      knob: head ? null : [Math.round(tip[0] - 7), Math.round(tip[1] - 7), Math.round(tip[0] - 7) + 14, Math.round(tip[1] - 7) + 14],
      stubs: [at(Math.min(42, total / 2)), at(Math.max(total - 42, total / 2))],
    };
  }

  // gezeichnet wird umgekehrt zur Wichtigkeit: Das Wichtigste liegt oben. Liegt ein Zeichen auf dem Klotz einer Linie (zwei Zeichen im
  // selben Feld lassen ihm keinen Platz), rückt das Ende ein wenig, bleibt aber im Zielfeld; sonst liegt die Linie über den Zeichen.
  strokes() {
    const share = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const hit = (shape) => Math.max(0, ...this.boxes.map((box) => share(box, [shape.knob[0] - 2, shape.knob[1] - 2, shape.knob[2] + 2, shape.knob[3] + 2])));
    for (const want of this.queue) {
      if (!want.shape.knob || !want.shape.d || hit(want.shape) <= 20) continue;
      // das Ende bleibt im Zielfeld (höchstens 44 vor der Mitte); bleibt ein Zeichen im Weg, liegt die Linie mit ihrem Klotz über den Zeichen
      let best = want.shape;
      for (const end of [38, 44, 22]) { const next = this.shape({ ...want, end }); if (next.d && hit(next) < hit(best)) best = next; if (hit(best) <= 20) break; }
      want.shape = best;
      want.top = hit(best) > 20;
    }
    this.tops = [];
    for (const { cls, kind = '', under, top, shape: { d, head, neck, knob } } of this.queue.reverse()) {
      const off = this.off(kind), group = el('g', { class: `hv-line ${cls}${off}`, ...(under && d ? { 'data-under': d } : {}) }, top ? undefined : this.over);
      if (top) this.tops.push(group);
      // kein freier Weg: Der Schaft liegt unter den Figuren, Spitze und Klotz bleiben oben
      const shaft = under && d ? el('g', { class: `hv-line ${cls} is-under${off}` }, this.under) : group;
      // deckt: ein Klotz am Ende bei der gedeckten Figur (keine Spitze: so bleibt es auch ohne Farbe vom Angriff verschieden); gepunktet: hohl
      stroke(group, { d, head: head ? head.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ') : '', neck, knob: knob && [knob[0], knob[1], 14], links: cls.includes('pin') }, shaft);
    }
    this.queue = [];
  }

  // tritt zurück, wenn in der Tafel eine andere Zeile unter der Maus liegt
  off(kind) { return this.focus && kind && this.focus !== kind ? ' hv-back' : ''; }

  // Zeichen unten im Feld: links, rechts oder (wenn beide Ecken etwas verdecken würden) in der Mitte. Oben sitzen Chessies Urteil-Schilder,
  // und die Gesichter bleiben frei. side: die gewünschte Ecke. Gewählt wird der Platz, der am wenigsten kostet: kein anderes Zeichen im
  // selben Feld, keine Pfeilspitze, kein Klotz, kein Linienende darunter; erst danach zählt, ob der Nachbar dieselbe Ecke schon nutzt.
  // small: kleiner gezeichnet (2 statt 3 Einheiten des Bretts je Einheit des Zeichens)
  icon(name, square, side, tone = '', kind = '', { small = false } = {}) {
    const [x, y] = this.board().xy(square), { w, h } = outline(name), dot = small ? 2 : DOT, width = w * dot, height = h * dot;
    const inset = this.framed.has(square) ? 12 : 2, top = y + 100 - inset - height;      // in den roten Eckklammern rückt das Zeichen nach innen, sonst läge es auf ihnen
    const left = { l: x + inset, r: x + 100 - inset - width, c: x + 50 - width / 2 }, corner = (at) => `${at === 'l' ? x : x + 100}/${y}`;
    const inside = ([px, py], [x0, y0, x1, y1]) => px > x0 && px < x1 && py > y0 && py < y1;
    const share = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    let best = null;
    for (const [rank, at] of (side === 'l' ? ['l', 'r', 'c'] : ['r', 'l', 'c']).entries()) {
      const box = [left[at], top, left[at] + width, top + height];
      let cost = rank === 0 ? 0 : at === 'c' ? 12 : 1;
      if (at !== 'c' && this.taken.has(corner(at))) cost += 0.5;
      for (const other of this.boxes) if (share([box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3], other) > 0) cost += 1000;
      for (const [a, b, c] of this.heads) { let hit = 0, all = 0; for (let i = 0; i <= 6; i++) for (let k = 0; k <= 6 - i; k++) { all++; if (inside([(a[0] * i + b[0] * k + c[0] * (6 - i - k)) / 6, (a[1] * i + b[1] * k + c[1] * (6 - i - k)) / 6], box)) hit++; } cost += 120 * hit / all; }
      for (const knob of this.knobs) cost += 40 * share(box, [knob[0] - 2, knob[1] - 2, knob[2] + 2, knob[3] + 2]) / 324;
      for (const stub of this.stubs) if (inside(stub, box)) cost += 3;
      if (!best || cost < best.cost) best = { at, box, cost };
    }
    if (best.cost >= 25 && best.cost < 1000 && name === 'chain' && !small) return this.icon(name, square, side, tone, kind, { small: true });      // die Kette läge auf einer Pfeilspitze: klein hat sie eher Platz
    if (best.at !== 'c') this.taken.add(corner(best.at));
    this.boxes.push(best.box);
    const group = el('g', { class: `hv-icon hv-icon-${name}${tone ? ` tone-${tone}` : ''}${this.off(kind)}`, transform: `translate(${best.box[0]} ${best.box[1]}) scale(${dot})` }, this.icons);
    paint(name, group);
  }

  // sagt der Tafel, was gilt: was auf dem Brett steht, sonst der blasse alte Text (neue Stellung), sonst der Text der letzten Figur, sonst nichts
  tell() {
    this.watch();
    const board = this.board(), over = this.pointer ? board.squareAt(this.pointer) : null, onPiece = Boolean(over && board.pieces.has(over)) && !this.ended;
    let state = null, mode = '';
    if (this.live) { state = this.live; mode = 'live'; }
    else if (this.settling && onPiece) { state = this.lastLive && !this.dimOver ? { ...this.lastLive, dim: true } : { key: 'blank', blank: true }; mode = 'dim'; }
    else if (this.memory) { state = { ...this.memory.state, stale: true }; mode = 'stale'; }
    const id = state ? `${mode}|${state.key}` : '';
    if (id === this.told) return;
    this.told = id;
    if (mode === 'live') this.lastLive = state; else if (!state) this.lastLive = null;
    if (mode !== 'dim') { clearTimeout(this.dimTimer); this.dimTimer = 0; this.dimOver = false; }
    this.onChange(state, mode === 'live');
  }

  // Rauten und Eckklammern einer Figur, die nicht gewählt ist; blass, wenn sie gerade nicht ziehen darf
  targets(info) {
    const board = this.board(), pale = !(info.turn && info.color === this.you()), cls = (kind) => `${pale ? ' other' : ''}${this.off(kind)}`;
    for (const to of info.moves) {
      const [x, y] = board.xy(to), diamond = el('g', { class: `target-diamond${cls('move')}` }, this.under);
      const points = `${x + 50},${y + 34} ${x + 66},${y + 50} ${x + 50},${y + 66} ${x + 34},${y + 50}`;
      for (const part of ['edge', 'line']) el('polygon', { points, class: part }, diamond);
    }
    for (const { to } of info.takes) board.brackets(...board.xy(to), `target-frame${cls('take')}`, this.under);
  }

  draw() {
    const board = this.board(), shown = this.on ? this.shown : null, dragging = Boolean(board.drag?.image), preview = shown && this.preview;
    const key = shown ? [this.epoch, shown.square, preview?.to].join('|') : '';      // epoch: dieselbe Figur in einer neuen Stellung ist etwas Neues
    if (key !== this.key) { this.key = key; this.lit = []; this.litKind = ''; }      // etwas anderes wird gezeigt: Die Zeile der Tafel, die aufleuchten liess, gibt es nicht mehr
    const signature = shown ? [shown.square, shown.source, preview?.to, dragging, this.lit.join(), this.litKind, board.flipped].join('|') : '';
    if (signature === this.signature) return this.tell();
    this.signature = signature;
    this.layers();
    this.under.replaceChildren();
    this.over.replaceChildren();
    this.taken = new Set();
    this.focus = shown ? this.litKind : '';
    this.gaps = [];
    this.queue = []; this.boxes = []; this.heads = []; this.knobs = []; this.stubs = [];
    this.framed = new Set(shown ? [...shown.info.takes.map(({ to }) => to), ...(shown.source === 'select' ? [shown.square] : [])] : []);      // Felder mit Eckklammern
    // gewählte Figur, und in der Tafel liegt eine Zeile unter der Maus, die nicht von Zügen handelt: Die Punkte des Bretts treten zurück
    board.svg.classList.toggle('hv-moves-back', Boolean(shown && shown.source === 'select' && !preview && !dragging && this.focus && this.focus !== 'move' && this.focus !== 'take'));
    if (!shown) { this.live = null; return this.tell(); }
    const { info, words, square } = shown, sign = words.verdict.sign;
    this.icons = el('g', { class: 'hv-icons' });
    // Linien lassen um die Zugrauten eine Lücke
    if (!preview) this.gaps = info.moves.map((to) => this.centre(to));
    for (const lit of this.lit) { const [x, y] = board.xy(lit); for (const part of ['edge', 'line']) el('rect', { x: x + 5, y: y + 5, width: 90, height: 90, class: `hv-lit ${part}` }, this.under); }
    // die gewählte Figur: Rauten und Klammern zeichnet das Brett selbst
    if (shown.source !== 'select') this.targets(info);
    for (const aim of info.aims) { const [x, y] = board.xy(aim), group = el('g', { class: `hv-aim${this.focus ? ' hv-back' : ''}`, transform: `translate(${x} ${y})` }, this.under); for (const part of ['edge', 'line']) el('path', { d: 'M6 31V6H31M69 6H94V31M94 69V94H69M31 94H6V69', class: part }, group); }
    if (preview) {
      // Zielfeld-Vorschau: wer die Figur dort schlagen könnte, und wie es ihr dort ginge
      const land = preview.landing, shape = preview.words.sign;
      for (const taker of land.takers) this.line(taker.square, preview.to, 'attack', { head: true });
      this.routes();
      if (shape) this.icon(shape, preview.to, 'r', preview.words.tone);
      for (const taker of land.takers) this.icon('sword', taker.square, 'l');
      this.strokes();
      this.over.append(this.icons, ...this.tops);
      this.live = { key, info, words, selected: true, preview };
      return this.tell();
    }
    this.tops = [];
    if (!dragging) {
      const pinner = info.pin?.by;
      const near = (other) => Math.max(Math.abs(other.charCodeAt(0) - square.charCodeAt(0)), Math.abs(other[1] - square[1])) === 1;      // Nachbarfeld: Die Linie wäre nur ein Stummel
      const both = new Set(info.defenders.map((one) => one.square).filter((one) => info.guards.some((ward) => ward.square === one)));      // decken sich gegenseitig: zwei Linien nebeneinander
      const far = (one) => !near(one.square) && !one.behind && !one.passing;      // Linie nur, wenn sie mehr als ein Stummel wäre und nichts dazwischen steht (behind, passing: nur das Zeichen)
      // Wünsche nach Wichtigkeit: Fessel und Angreifer (Pfeil), wer sie deckt (voll), wen sie deckt (gepunktet)
      if (info.pin) this.line(info.pin.by, info.pin.king, 'attack pin', { head: true, kind: 'attacker' });
      for (const by of info.attackers) if (by.square !== pinner) this.line(by.square, square, 'attack', { head: true, kind: 'attacker' });
      for (const one of info.defenders) if (far(one)) this.line(one.square, square, 'defend', { shift: both.has(one.square) ? -5 : 0, kind: 'defender' });      // von der anderen Seite her gezeichnet: dasselbe Vorzeichen legt sie daneben
      for (const one of info.guards) if (far(one)) this.line(square, one.square, 'guard', { shift: both.has(one.square) ? -5 : 0, kind: 'guard' });
      this.routes();
      // Zeichen, das Wichtigste zuerst: Jedes nimmt den Platz, an dem es keine Spitze, keinen Klotz und kein anderes Zeichen verdeckt
      if (sign) this.icon(sign, square, 'r', words.verdict.tone);
      if (info.pin) this.icon('chain', square, 'l', '', 'attacker', { small: Boolean(sign) && this.framed.has(square) });      // in den Klammern der gewählten Figur ist neben dem Zustandszeichen nur für die kleine Kette Platz
      for (const by of info.attackers) this.icon('sword', by.square, 'l', '', 'attacker');
      for (const one of info.defenders) this.icon('shield', one.square, 'l', '', 'defender');
      // zielen hierher, sind aber gefesselt: kleine Kette, keine Linie
      for (const one of [...info.heldAttackers, ...info.heldDefenders]) this.icon('chain', one.square, 'l', '', 'held', { small: true });
      // wen sie deckt: Umriss-Schild
      for (const one of info.guards) this.icon('outline', one.square, 'r', '', 'guard');
      this.strokes();
    }
    this.over.append(this.icons, ...this.tops);
    this.live = { key, info, words, selected: shown.source === 'select', preview: null };
    this.tell();
  }
}

// Legende: Zeichen, Text, Ton, Linie dazu
const LEGEND = [
  ['move', t('Dorthin kann sie ziehen')], ['take', t('Das kann sie schlagen')], ['aim', t('Bauer: schlägt nur hierhin')],
  ['sword', t('greift die Figur an'), '', 'attack'], ['shield', t('deckt die Figur'), '', 'defend'], ['outline', t('wird von ihr gedeckt'), '', 'guard'],
  ['chain', t('gefesselt: darf nicht weg')], ['safe', t('sicher'), 'good'], ['covered', t('angegriffen, aber gedeckt'), 'warn'], ['care', t('Vorsicht'), 'bad'],
  ['open', t('ungedeckt: niemand schlägt zurück'), 'good'], ['swap', t('Tausch'), 'warn'],
];
const ROW_ICON = { move: 'move', take: 'take', attacker: 'sword', defender: 'shield', held: 'chain', guard: 'outline' };
const SEEN = 'chessie-relations-seen';      // '1': Die Legende stand schon einmal da
const NEAR = '.card, .full-hint';      // was in der Spalte der Tafel stehen kann: Tafeln und der Hinweis zum Vollbild
const html = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };

// Der Text zur Figur in der Tafel „Erklärung“: Titel in der Titelzeile, dann der Kernsatz mit Zeichen, die Zeilen mit denselben Zeichen wie auf
// dem Brett, zuletzt der Grund. Er liegt über der Erklärung, die darunter stehen bleibt und der Tafel ihre Höhe gibt: So springt nichts, wenn
// die Maus übers Brett fährt; ist der Text länger als die Tafel, deckt er so lange zu, was darunter steht (hover.css). Fährt man über eine
// Zeile, leuchten ihre Felder auf dem Brett auf. Die Legende steht da, wenn der Haken zum ersten Mal an ist, danach hinter dem „?“ in der Titelzeile.
// Vorleseprogramme hören nur den Kernsatz zur gewählten Figur (said), nicht was unter der Maus vorbeizieht.
export class HoverPanel {
  // card: die Tafel; node: der eigene Behälter darin; body: die Erklärung, über der er liegt; frame: der Rahmen des Bretts; view: HoverView
  constructor(card, node, { body, frame, view }) {
    Object.assign(this, { card, node, body, frame, view, on: false, open: false, state: null, key: '', liveKey: '', spoken: '' });
    const head = card.querySelector('.card-head');
    this.title = html('h2', 'hv-title');
    this.help = html('button', 'hv-help', '?');
    this.help.type = 'button';
    this.help.title = t('Zeichen auf dem Brett erklären');
    this.help.setAttribute('aria-label', this.help.title);
    this.help.setAttribute('aria-controls', node.id);
    this.help.onclick = () => { if (this.open) this.close(); else { this.open = true; view.dismiss(); } this.render(this.state); };
    this.said = html('p', 'visually-hidden');
    this.said.setAttribute('aria-live', 'polite');
    this.title.hidden = this.help.hidden = true;
    head.append(this.title, this.help);
    card.append(this.said);
    node.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') view.hold(true); });
    node.addEventListener('pointerleave', () => { view.hold(false); view.highlight(null); });
    // die Tafel wird breiter, höher oder bekommt den Tipp-Knopf: Der Text bleibt genau über der Erklärung
    if (typeof ResizeObserver !== 'function') return;
    new ResizeObserver(() => { this.place(); if (!this.title.hidden) this.fit(); }).observe(card);
    // das Brett oder eine Nachbartafel ändert die Grösse: Der freie Platz der Spalte ist ein anderer
    const room = new ResizeObserver(() => this.fill());
    for (const one of [frame, ...card.closest('.side').querySelectorAll(NEAR)]) if (one !== card) room.observe(one);
  }

  get enabled() { return this.on; }
  set enabled(value) {
    const on = Boolean(value);
    if (on === this.on) return;
    this.on = on;
    this.card.classList.toggle('hv-on', on);
    this.help.hidden = !on;
    this.open = on && !this.seen();      // zum ersten Mal an: Die Legende steht da, bis die erste Figur gezeigt wird
    this.fill();
    this.render(null);
  }
  seen() { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } }      // ohne Speicher: nicht bei jedem Einschalten wieder
  close() { this.open = false; try { localStorage.setItem(SEEN, '1'); } catch { /* dann eben beim nächsten Mal nochmals */ } }

  render(state) {
    const { node, view } = this;
    this.state = state = this.on && state && !state.blank ? state : null;
    // eine Figur erscheint neu auf dem Brett: Die Legende macht ihr Platz
    const live = Boolean(state && !state.stale && !state.dim), fresh = live && state.key !== this.liveKey;
    this.liveKey = live ? state.key : '';
    if (fresh && this.open) this.close();
    const mode = !this.on ? '' : this.open ? 'legend' : state ? (state.preview ? 'preview' : 'piece') : '';
    this.help.setAttribute('aria-expanded', String(mode === 'legend'));
    this.card.classList.toggle('hv-live', Boolean(mode));
    node.hidden = this.title.hidden = !mode;
    node.classList.toggle('is-dim', mode !== 'legend' && Boolean(state?.dim));
    this.say(mode !== 'legend' && state?.selected && !state.preview ? state : null);
    const key = `${mode}|${mode === 'legend' ? view.touch : state?.key}`;
    if (key === this.key) return this.place();
    this.key = key;
    node.dataset.state = mode;
    if (!mode) return node.replaceChildren();
    const parts = [];
    if (mode === 'legend') {
      this.title.textContent = t('Angriff und Deckung');
      parts.push(html('p', 'hv-look', view.touch ? t('Tipp eine Figur an. Dann zeigt das Brett diese Zeichen:') : t('Fahr mit der Maus auf eine Figur. Dann zeigt das Brett diese Zeichen:')));
      const legend = html('ul', 'hv-legend');
      // zu Schwert, Schild und Umriss-Schild gehört je eine Linie: Sie steht hinter dem Wort
      for (const [name, text, tone, line] of LEGEND) { const item = html('li'), words = html('span', '', text); if (line) words.append(' ', lineNode(line)); item.append(iconNode(name, tone), words); legend.append(item); }
      parts.push(legend);
    } else {
      const { words, preview } = state, verdict = preview ? preview.words : words.verdict, list = preview ? verdict.rows : words.rows;
      this.title.textContent = verdict === words.verdict ? words.title : verdict.title;
      // der Kernsatz steht zuoberst: zuerst, wie es um die Figur steht, dann die Einzelheiten
      const box = html('p', `hv-verdict${verdict.tone ? ` tone-${verdict.tone}` : ''}${verdict.sign ? '' : ' no-sign'}`), text = html('span');
      text.append(html('b', '', `${verdict.label}: `), verdict.text);
      box.append(...(verdict.sign ? [iconNode(verdict.sign, verdict.tone)] : []), text);
      parts.push(box);
      const rows = html('ul', 'hv-rows');
      for (const row of list) {
        const item = html('li', `hv-row kind-${row.kind}`), line = html('span', 'hv-row-text');
        line.append(html('b', '', row.label), ' ', html('span', '', row.text));
        item.append(iconNode(ROW_ICON[row.kind]), line);
        item.addEventListener('pointerenter', () => { view.highlight(row.kind === 'move' ? [] : row.squares, row.kind); item.classList.add('is-lit'); });      // „kann ziehen“: Die Rauten bleiben stehen, der Rest tritt zurück; das genügt
        item.addEventListener('pointerleave', () => { view.highlight(null); item.classList.remove('is-lit'); });
        rows.append(item);
      }
      if (!list.length && !preview && !words.why) rows.append(html('li', 'hv-row hv-none', t('Hier ist nichts los.')));
      if (rows.children.length) parts.push(rows);
      if (!preview && words.why) parts.push(html('p', 'hv-why', words.why));
    }
    node.replaceChildren(...parts);
    this.place();
    this.fit();
  }

  // Endet die Spalte über der Unterkante des Bretts, wird die Tafel um das höher, was frei ist (hover.css --hv-fill, dort mit Obergrenze): So
  // hat der Text zur Figur öfter ganz Platz, und die Seite wird nicht höher. Gemessen wird nur, wenn sich die Anordnung ändert (Fenster,
  // Nachbartafeln, Umhängen in app.js seatExplain), nie beim Fahren über das Brett
  fill() {
    const { card, frame } = this;
    card.style.removeProperty('--hv-fill');
    if (!this.on) return;
    const box = card.getBoundingClientRect();
    const ends = [...card.closest('.side').querySelectorAll(NEAR)].map((one) => one.getBoundingClientRect()).filter((one) => one.width && one.left < box.right && one.right > box.left).map((one) => one.bottom);
    const free = Math.floor(frame.getBoundingClientRect().bottom - Math.max(...ends));
    if (free > 0) card.style.setProperty('--hv-fill', `${Math.round(box.height) + free}px`);
  }

  // Der Titel bleibt einzeilig, damit die Titelzeile nie höher wird: Ist er zu lang („Gegnerischer Springer auf f6“ in der schmalen Tafel), wird er enger und kleiner
  fit() {
    const { title } = this;
    for (const step of ['', 'fit-1', 'fit-2', 'fit-3', 'fit-4']) { title.className = `hv-title ${step}`.trim(); if (title.scrollWidth <= title.clientWidth) break; }
  }

  // gewählte Figur: Titel und Kernsatz für Vorleseprogramme, einmal je Figur und Stellung
  say(state) {
    const text = state ? `${state.words.title}. ${state.words.verdict.label}: ${state.words.verdict.text}` : '';
    if (text === this.spoken) return;
    this.spoken = text;
    this.said.textContent = text;
  }

  // Der Behälter liegt genau über der Erklärung: von der Titelzeile (oder dem Tipp-Knopf, der am Handy darunter sitzt) bis zum unteren Rand
  // der Tafel, und weiter, wenn sein Text länger ist. Ränder und Abstände wie die Tafel, in welcher Anordnung sie auch gerade steht
  place() {
    const { card, node, body } = this;
    if (node.hidden) return;
    const css = getComputedStyle(card), px = (name) => parseFloat(css[name]) || 0, above = body.previousElementSibling, top = above.offsetTop + above.offsetHeight, edge = px('borderBottomWidth');
    const gap = parseFloat(getComputedStyle(above).marginBottom) || 0;
    const least = card.clientHeight - top + edge;
    const style = `top: ${top}px; left: ${-edge}px; right: ${-edge}px; min-height: ${least}px; border-width: 0 ${edge}px ${edge}px; padding: ${gap}px ${px('paddingRight')}px ${px('paddingBottom')}px ${px('paddingLeft')}px;`;
    node.style.cssText = style;
    const over = node.offsetHeight > least + 1;
    node.classList.toggle('is-over', over);
    if (!over) return;
    // länger als die Tafel: Der Rand soll keine Zeile der Tafel darunter halbieren, also reicht er bis unter die angeschnittene Zeile
    let next = card.nextElementSibling;
    while (next && !next.getClientRects().length) next = next.nextElementSibling;
    const end = node.getBoundingClientRect().bottom, cut = next ? [...next.querySelectorAll(':scope > *, :scope > * > *')].map((one) => one.getBoundingClientRect()).filter((one) => one.top < end - 1 && one.bottom > end && one.height <= CUT_MAX) : [];
    if (cut.length) node.style.minHeight = `${node.offsetHeight + Math.ceil(Math.max(...cut.map((one) => one.bottom)) - end) + CUT_GAP}px`;
  }
}
