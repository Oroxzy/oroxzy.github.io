// Vorführung zur Eröffnung: Während das Info-Feld erzählt (opening-field.js), zeigt das Brett mit, was gesagt wird: die Züge, wen eine
// Figur angreift oder deckt, welches Feld gemeint ist. Was wann kommt, steht in opening-show.js, nach den Zeitmarken der Aufnahmen.
// Die Partie bleibt dabei unberührt: begin() merkt sich, was auf dem Brett stand, end() stellt es zurück. Ein Klick aufs Brett holt
// die Partie sofort zurück, die Stimme erzählt weiter. scenesOf ist ohne DOM (getestet in tests-opening.js). Gestaltung: css/opening.css
import { isEnglish } from './lang.js';
import { OPENING_SHOW } from './opening-show.js';
import { Marks } from './why-show.js';

// auf Englisch ein eigenes Drehbuch: andere Namen, und das Gesagte kommt in anderer Reihenfolge
const SHOW = isEnglish() ? (await import('./opening-show-en.js')).OPENING_SHOW : OPENING_SHOW;

const STEP = 400, LONGEST = 1100;         // ms je Zug: mindestens; höchstens, wenn bis zum nächsten Einsatz Zeit ist (Ziehen dauert um 500, Schlagen um 1000)
const REPLAY = 2600;                      // ms für die Züge, die schon die Ansage des Namens vorspielt; sind es viele, gehen sie rascher
const HOLD = 1500;                        // ms, die das letzte Bild stehen bleibt
const PATIENCE = { start: 5000, stall: 3000 }; // ms: So lange wartet das Brett auf den Ton (Laden hängt, das Gerät hält ihn an)
const FILES = 'abcdefgh';

// ---------- Bilder ----------
const MEN = new Map([...FILES].flatMap((file, i) => [[file + 1, { color: 'w', type: 'rnbqkbnr'[i] }], [file + 2, { color: 'w', type: 'p' }], [file + 7, { color: 'b', type: 'p' }], [file + 8, { color: 'b', type: 'rnbqkbnr'[i] }]]));
const START = { men: MEN, last: [], check: null, mate: null };
const ROOK = { e1g1: ['h1', 'f1'], e1c1: ['a1', 'd1'], e8g8: ['h8', 'f8'], e8c8: ['a8', 'd8'] };

// ein Zug weiter: „e2e4“, mit + Schach, mit # Matt
function after({ men }, move) {
  const from = move.slice(0, 2), to = move.slice(2, 4), piece = men.get(from), next = new Map(men);
  next.delete(from);
  next.set(to, piece);
  if (piece.type === 'k' && ROOK[from + to]) { const [corner, beside] = ROOK[from + to]; next.set(beside, next.get(corner)); next.delete(corner); }
  const king = /[+#]$/.test(move) ? [...next].find(([, man]) => man.type === 'k' && man.color !== piece.color)[0] : null;
  return { men: next, last: [from, to], check: king, mate: move.endsWith('#') ? king : null };
}

// Alles zu einer Eröffnung: { from, line: Bilder der Eröffnung, name, was, woher, tipp } oder null. Ein Abschnitt ist eine Liste von
// Einsätzen: { at: Sekunden je Stimme, keep: Zeichen bleiben stehen, steps: [{ …Bild, jump: ohne Bewegung }], marks: [{ sort, a, b }] }
export function scenesOf(name) {
  const show = SHOW[name];
  if (!show) return null;
  const line = [START];
  for (const move of show.line.split(' ')) line.push(after(line.at(-1), move));
  const part = (cues, begin) => {
    let past = line.slice(0, begin + 1);
    return cues.map((cue) => {
      const what = cue.at(-1), scene = { at: cue.slice(0, -1), keep: false, steps: [], marks: [] };
      for (const token of what.split(' ').filter(Boolean)) {
        const [, a, sort, b] = token.match(/^([a-h][1-8])([>~»/-])([a-h][1-8])$/) || [];
        if (sort) scene.marks.push({ sort, a, b });
        else if (token === '+') scene.keep = true;
        else if (token[0] === '=') { past = line.slice(0, Number(token.slice(1)) + 1); scene.steps.push({ ...past.at(-1), jump: true }); }
        else if (token === '<') { past = past.slice(0, -1); scene.steps.push({ ...past.at(-1), jump: true }); }
        else if (token[0] === '@' || token[0] === '!') scene.marks.push({ sort: token[0], a: token.slice(1) });
        else if (token[0] === '|') scene.marks.push({ sort: '|', a: token.slice(1) });
        else { past = [...past, after(past.at(-1), token)]; scene.steps.push(past.at(-1)); }
      }
      return scene;
    });
  };
  return {
    from: show.from, line,
    name: [{ at: [0, 0], keep: false, steps: [{ ...START, jump: true }, ...line.slice(1, show.from + 1)], marks: [] }],
    was: part(show.was, show.from), woher: part(show.woher, line.length - 1), tipp: part(show.tipp, line.length - 1),
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- auf dem Brett ----------
export class OpeningStage extends Marks {
  // board(): das Brett; voice(): 0 Magnus, 1 Anna; free(): ist das Brett zu sehen und nicht schon für etwas anderes gebraucht?
  // onBegin(): die Zeichen der Partie wegräumen; onEnd(): die Partie wieder zeichnen; sign: Schild „Vorführung“ (index.html) oder null
  constructor({ board, voice = () => 0, free = () => true, onBegin = () => {}, onEnd = () => {}, sign = null }) {
    super(board);
    Object.assign(this, { voice, free, onBegin, onEnd, sign });
    this.on = false;
    this.turn = 0;                        // jeder neue Abschnitt macht den vorigen ungültig
    this.running = Promise.resolve();
    this.clock = null;                    // () => Sekunde in der laufenden Aufnahme; null, solange sie nicht angefangen hat
    this.shown = [];                      // Zeichen, die gerade stehen
    this.saved = null;
    this.patience = PATIENCE;
  }

  // Hat etwas anderes (Erklärtafel, Lektion) das Brett genommen, gehört es ihm
  get mine() { return this.on && this.board().shownFen === this.key; }

  begin(name) {
    const scenes = this.free() ? scenesOf(name) : null;
    if (!scenes) { this.end(); return; }
    const board = this.board();
    this.turn++;
    if (!this.mine) {
      board.settle();
      this.saved = { men: new Map(board.pieces), marks: { ...board.marks, hint: [] }, fen: board.shownFen };
      this.on = true;
      this.onBegin();
    }
    this.scenes = scenes;
    this.key = board.shownFen = `Vorführung ${name}`;
    board.setArrows([]);
    if (this.sign) this.sign.hidden = false;
    board.svg.parentElement?.classList.add('is-stage');
  }

  // ein Abschnitt beginnt: 'name', 'was', 'woher', 'tipp'. clock kommt dazu, sobald die Aufnahme anfängt
  part(id) {
    if (!this.on) return;
    const mine = ++this.turn;
    this.clock = null;
    this.running = this.play(this.scenes[id], id, () => mine === this.turn && this.on);
    this.watch(mine);
  }

  // Bleibt der Ton aus oder stehen, bekommt die Partie das Brett zurück; die Stimme darf es weiter versuchen
  watch(mine) {
    let last = null, since = performance.now();
    const timer = setInterval(() => {
      const second = this.clock?.() ?? null, now = performance.now();
      if (mine !== this.turn || !this.on) clearInterval(timer);
      else if (second !== last) { last = second; since = now; }
      else if (now - since > (second === null ? this.patience.start : this.patience.stall)) { clearInterval(timer); this.end(); }
    }, 200);
  }

  // ohne Stimme: so lange, wie Magnus für den Abschnitt braucht. Ergebnis wie speak(): true, wenn nichts dazwischenkam
  async pace(id, begins) {
    const mine = this.turn, since = performance.now(), clock = () => (performance.now() - since) / 1000;
    begins(clock);
    while (id !== 'name' && clock() < this.scenes[id].at(-1).at[0]) { await sleep(60); if (mine !== this.turn) return false; }
    return true;
  }

  // erfüllt, sobald alles bis hierher gezeigt ist
  settled() { return this.running; }

  async play(scenes, id, alive) {
    const { line, from } = this.scenes, which = this.voice();
    if (id !== 'name') {
      this.paint([]);
      const begin = line[id === 'was' ? from : line.length - 1];
      if (!same(this.board().pieces, begin.men)) this.place({ ...begin, jump: true });
    }
    for (const [i, { at, keep, steps, marks }] of scenes.entries()) {
      while (id !== 'name' && !(this.clock?.() >= at[which])) { await sleep(30); if (!alive()) return; }
      if (!keep) this.paint([]);
      for (const [k, step] of steps.entries()) {
        const landed = this.place(step), next = scenes[i + 1]?.at[which];
        if (step.jump) { if (steps[k + 1] || marks.length) await sleep(180); } else {
          // solange Zeit ist, darf die Figur in Ruhe ankommen; sonst geht es zum nächsten Zug
          const spare = id === 'name' ? Math.max(330, REPLAY / from) : next === undefined ? LONGEST : ((next - (this.clock?.() ?? next)) * 1000) / (steps.length - k);
          await sleep(Math.min(STEP, Math.max(330, spare)));
          if (alive()) await Promise.race([landed, sleep(Math.max(0, Math.min(LONGEST, spare) - STEP))]);
        }
        if (!alive()) return;
      }
      if (marks.length) this.paint(keep ? [...this.shown, ...marks] : marks);
    }
  }

  // eine Stellung aufs Brett; Ergebnis: erfüllt, sobald die Figur angekommen ist
  place({ men, last, check, mate, jump }) {
    const board = this.board();
    if (!this.mine) { this.end(); return Promise.resolve(); }
    return new Promise((resolve) => { board.setPosition([[...men].map(([square, man]) => ({ square, ...man }))], { last, check, mate, motion: jump ? null : 'fast', onLand: resolve }); });
  }

  // die Zeichen zu dem, was gerade gesagt wird. fill, beam und cross (why-show.js) zeichnen; danach formt paint sie nach (Gestaltung:
  // css/opening.css): Felder bekommen einen dunklen Rand, Strahlen lassen die Gesichter frei und enden in Spitze (greift an) oder
  // Schild (deckt), das Kreuz rückt von der Figur an den Feldrand. Was schon stand, heisst „kept“ und blendet nicht nochmals auf
  paint(marks) {
    if (!this.mine) { this.end(); return; }
    const board = this.board(), arrows = [], before = this.shown;
    this.shown = marks;
    this.open(board);
    const real = Boolean(this.under && this.over && board.xy);          // im Test gibt es kein Brett zum Zeichnen
    const mid = (square) => board.xy(square).map((v) => v + 50), has = (square) => board.pieces.has(square);
    const set = (node, cls, points) => { node.setAttribute('class', cls); if (points) node.setAttribute('points', points.map((p) => p.map((v) => Math.round(v)).join(',')).join(' ')); return node; };
    // dunkler Rand unter dem zuletzt gezeichneten Feld
    const rim = () => { const line = real && this.under.lastElementChild; if (line) line.before(set(line.cloneNode(), `${line.getAttribute('class')} edge`)); };
    const shape = (a, b, sort, cls) => {
      if (!real) return;
      const [edge, core] = [...this.over.children].slice(-2), [A, B] = [mid(a), mid(b)], wide = Math.abs(B[0] - A[0]) > Math.abs(B[1] - A[1]);
      const points = [A, B], knight = A[0] !== B[0] && A[1] !== B[1] && Math.abs(B[0] - A[0]) !== Math.abs(B[1] - A[1]);
      if (knight) {
        // ums Eck wie auf der Erklärtafel, aber auf dem Weg, auf dem weniger Figuren stehen: [Eckfeld, Feld auf dem langen Schenkel]
        const file = FILES[(FILES.indexOf(a[0]) + FILES.indexOf(b[0])) / 2], rank = (Number(a[1]) + Number(b[1])) / 2;
        const ways = [[b[0] + a[1], wide ? file + a[1] : b[0] + rank], [a[0] + b[1], wide ? file + b[1] : a[0] + rank]], count = (way) => way.filter(has).length;
        if (!wide) ways.reverse();
        points.splice(1, 0, mid((count(ways[1]) < count(ways[0]) ? ways[1] : ways[0])[0]));
      }
      // Anfang und Ende kürzen (Mass: Felder, 100 je Feld). Die Figur steht höher als ihr Feld (Kopf bis 20 darüber, Gesicht im oberen
      // Drittel): Nach oben beginnt der Strahl über dem Kopf, von oben endet er darüber; sonst geht er an Schulter oder Fuss vorbei
      const step = (p, q) => [q[0] - p[0], q[1] - p[1]], reach = (d) => Math.max(Math.abs(d[0]), Math.abs(d[1])), upright = (d) => Math.abs(d[1]) > Math.abs(d[0]);
      const out = step(points[0], points[1]), into = step(points.at(-2), points.at(-1)), room = points.length === 2 ? reach(out) : Infinity;
      let start = !has(a) ? 0 : upright(out) && out[1] < 0 ? 72 : 30;
      let end = sort === '»' ? (has(b) ? 36 : 0) : !has(b) ? 30 : upright(into) && into[1] > 0 ? 72 : 36;
      // Nachbarn: nur das Zeichen an der Kante. Nach oben sässe es dort auf dem eigenen Gesicht, darum höher: am Fuss der Figur darüber
      if (start + end > room - 12) [start, end] = upright(out) && out[1] < 0 ? [room - 50, 24] : [room / 2 - 6, room / 2 - 6];
      const from = points[0].map((v, i) => v + (out[i] * start) / reach(out)), tip = points.at(-1).map((v, i) => v - (into[i] * end) / reach(into));
      const long = Math.hypot(...into), w = into.map((v) => v / long), back = (by, side = 0) => [tip[0] - w[0] * by - w[1] * side, tip[1] - w[1] * by + w[0] * side];
      const head = sort === '>' ? [tip, back(24, 13), back(24, -13), tip] : sort === '~' ? [[-13, -15], [13, -15], [13, 2], [0, 16], [-13, 2], [-13, -15]].map(([x, y]) => [back(14)[0] + x, back(14)[1] + y]) : null;
      const line = [from, ...points.slice(1, -1), sort === '>' ? back(18) : sort === '~' ? back(14) : tip];
      set(edge, edge.getAttribute('class'), line);
      set(core, core.getAttribute('class'), line);
      if (head) this.over.append(set(core.cloneNode(), `stage-end ${cls}`, head));
      // freie Linie durch eine Figur hindurch (Fesselung): Der Strich setzt über ihr aus, als liefe er hinter ihr durch
      const files = FILES.indexOf(b[0]) - FILES.indexOf(a[0]), ranks = b[1] - a[1], far = Math.max(Math.abs(files), Math.abs(ranks));
      if (sort === '»' && (!files || !ranks || Math.abs(files) === Math.abs(ranks))) {
        const unit = Math.hypot(...out) / far, dashes = [];
        let at = (start / 100) * unit;
        for (let i = 1; i < far; i++) if (has(FILES[FILES.indexOf(a[0]) + i * Math.sign(files)] + (Number(a[1]) + i * Math.sign(ranks)))) { dashes.push(Math.max(0, (i - 0.32) * unit - at), 0.64 * unit); at = (i + 0.32) * unit; }
        if (dashes.length) for (const part of [edge, core]) part.style.strokeDasharray = [...dashes, 9999].map((v) => Math.round(v)).join(' ');
      }
    };
    for (const mark of marks) {
      const { sort, a, b } = mark, under = real ? this.under.children.length : 0, over = real ? this.over.children.length : 0;
      if (sort === '@') { this.fill(a, 'stage-square', 9); rim(); }
      else if (sort === '!') { this.fill(a, 'stage-square danger', 9); rim(); }
      else if (sort === '|') for (const file of a) for (let rank = 1; rank <= 8; rank++) { this.fill(file + rank, 'stage-file'); rim(); }
      else if (sort === '-') arrows.push({ from: a, to: b, kind: 'plan' });
      else if (sort === '/') {
        arrows.push({ from: a, to: b, kind: 'never' });
        this.cross(b);
        // steht dort eine Figur, sitzt das Kreuz auf dem Pfeil an der Feldkante statt auf ihrem Gesicht
        if (real && has(b)) { const d = [0, 1].map((i) => mid(a)[i] - mid(b)[i]), far = Math.max(...d.map(Math.abs)); for (const part of [...this.over.children].slice(-2)) part.setAttribute('transform', `translate(${d.map((v) => Math.round((v * 54) / far)).join(' ')})`); }
      } else {
        const cls = { '>': 'hit', '~': 'guard', '»': 'line' }[sort];
        if (sort !== '»') { this.fill(b, `stage-goal ${cls}`, sort === '>' ? 7 : 15); rim(); }
        this.beam(a, b, `stage ${cls}`);
        shape(a, b, sort, cls);
      }
      if (real && before.includes(mark)) for (const node of [...[...this.under.children].slice(under), ...[...this.over.children].slice(over)]) node.classList.add('kept');
    }
    board.setArrows(arrows);
  }

  // Brett gedreht: Die Zeichen liegen noch wie vorher
  redraw() { if (this.mine && this.flipped !== this.board().flipped) this.paint(this.shown); }

  // Schluss: Das letzte Bild bleibt kurz stehen, dann steht die Partie wieder da. Ergebnis: ob niemand dazwischenkam
  async finish() {
    const mine = this.turn;
    await this.running;
    if (!this.on || mine !== this.turn) return;
    await sleep(HOLD);
    if (mine === this.turn) this.end();
  }

  end() {
    if (!this.on) return;
    const board = this.board(), mine = this.mine;
    this.on = false;
    this.turn++;
    this.clock = null;
    this.shown = [];
    this.clear();
    if (this.sign) this.sign.hidden = true;
    board.svg.parentElement?.classList.remove('is-stage');
    if (mine) {
      board.setArrows([]);
      board.setPosition([[...this.saved.men].map(([square, man]) => ({ square, ...man }))], this.saved.marks);
      board.shownFen = this.saved.fen;
    }
    this.saved = null;
    this.onEnd();
  }
}

const same = (a, b) => a.size === b.size && [...a].every(([square, man]) => b.get(square)?.type === man.type && b.get(square).color === man.color);
