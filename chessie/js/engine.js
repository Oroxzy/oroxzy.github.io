// Hülle um Stockfish (vendor/stockfish, GPL-3): eigenes Programm in einem Web Worker, gesprochen wird nur über
// UCI-Textzeilen. Es läuft immer höchstens eine Suche; eine neue Suche bricht die laufende ab.

// „info depth 18 … multipv 2 score cp 30 … pv c2c4 e7e6“ → { depth, rank, cp | mate, pv }; sonst null.
// cp und mate aus Sicht der Seite am Zug. Zwischenstände (lowerbound/upperbound) zählen nicht.
export function parseInfo(line) {
  if (!line.startsWith('info ') || line.includes('lowerbound') || line.includes('upperbound')) return null;
  const depth = /\bdepth (\d+)/.exec(line);
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pv = /\bpv (.+)$/.exec(line);
  if (!depth || !score || !pv) return null;
  const rank = /\bmultipv (\d+)/.exec(line);
  return {
    depth: Number(depth[1]),
    rank: rank ? Number(rank[1]) : 1,
    [score[1]]: Number(score[2]),
    pv: pv[1].trim().split(/\s+/),
  };
}

const START_LIMIT = 20000;   // meldet sich Stockfish so lange nicht (eine fehlende WASM-Datei gibt keinen Fehler), gilt er vorerst als ausgefallen
const SLOW = 5000;           // so lange darf er laden, ohne dass die Seite etwas dazu sagt
const PATIENCE = 9;          // so viele Fristen wartet die App, solange die WASM-Datei erreichbar ist (langsames Netz: 3 Minuten)
const RESTARTS = 3;          // so oft hintereinander startet er nach einem Absturz neu

// Läuft die Zeit mitten in einer Tiefe ab, stammt Rang 1 schon aus der neuen Tiefe und Rang 2 noch aus der alten; derselbe
// Zug kann dann zweimal dastehen. Darum: was zur neuen Tiefe gehört, dahinter die übrigen Züge der letzten ganzen Tiefe.
export function finalLines(lines, full = []) {
  const now = lines.filter(Boolean);
  const fresh = now.filter((line) => line.depth === now[0].depth), seen = new Set();
  return [...fresh, ...full, ...now].filter((line) => !seen.has(line.pv[0]) && seen.add(line.pv[0])).slice(0, now.length);
}

// Gibt es die WASM-Datei, und antwortet der Server? Dann ist nur das Netz langsam
async function reachable(url) {
  try { return (await fetch(url.replace(/\.js$/, '.wasm'), { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(15000) })).ok; } catch { return false; }
}

export class Engine {
  constructor(url = 'vendor/stockfish/stockfish-19-lite-single.js', makeWorker = (u) => new Worker(u), limit = START_LIMIT, isThere = reachable) {
    Object.assign(this, { url, makeWorker, limit, isThere });
    this.job = null;      // laufende Suche
    this.next = null;     // wartende Suche (nur die letzte zählt)
    this.crashes = 0;
    this.onRecover = () => {};   // Stockfish ist nach Ablauf der Frist doch noch gekommen
    this.onSlow = () => {};      // Laden dauert länger (slow = true) oder ist nun fertig (slow = false)
    this.start();
  }

  start() {
    this.options = {};
    this.failed = null;
    this.alive = false;
    this.slow = false;
    this.ready = new Promise((resolve, reject) => {
      this.onReady = resolve;
      this.onFail = reject;
    });
    this.ready.catch(() => {});
    const worker = this.worker = this.makeWorker(this.url);
    worker.onmessage = (event) => { if (worker === this.worker) this.receive(String(event.data)); };
    worker.onerror = (event) => { if (worker === this.worker) this.fail(event.message || 'Worker-Fehler'); };
    clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => { if (worker === this.worker && !this.alive && !this.failed) this.setSlow(true); }, SLOW);
    this.slowTimer.unref?.();
    this.wait(worker, PATIENCE);
    this.send('uci');
  }

  // Frist abwarten. Ist die WASM-Datei danach erreichbar, lädt sie nur langsam: weiter warten statt einen Ausfall melden
  wait(worker, left) {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const waiting = () => worker === this.worker && !this.alive && !this.failed;
      if (!waiting()) return;
      const there = left > 1 && await this.isThere(this.url);
      if (!waiting()) return;
      if (there) this.wait(worker, left - 1); else this.fail('Stockfish meldet sich nicht');
    }, this.limit);
    this.timer.unref?.();
  }

  setSlow(slow) {
    if (this.slow === slow) return;
    this.slow = slow;
    this.onSlow(slow);
  }

  send(text) { this.worker.postMessage(text); }

  fail(message) {
    this.failed = new Error(message);
    this.slow = false;
    this.onFail(this.failed);
    for (const job of [this.job, this.next]) if (job) job.reject(this.failed);
    this.job = this.next = null;
    // mitten im Rechnen abgestürzt: neu starten, die nächste Suche geht wieder
    if (this.alive && this.crashes++ < RESTARTS) { this.worker.terminate?.(); this.start(); }
  }

  receive(line) {
    if (line === 'uciok') { this.send('isready'); return; }
    if (line === 'readyok') {
      const late = this.failed;
      this.alive = true;
      this.failed = null;
      this.setSlow(false);
      this.onReady();
      if (late) { this.ready = Promise.resolve(); this.onRecover(); }
      return;
    }
    const job = this.job;
    if (!job) return;
    if (line.startsWith('bestmove')) {
      const best = line.split(/\s+/)[1];
      this.job = null;
      this.crashes = 0;
      job.resolve({ lines: finalLines(job.lines, job.full), best: best === '(none)' ? null : best, aborted: job.aborted });
      this.startNext();
      return;
    }
    const info = parseInfo(line);
    if (!info) return;
    job.lines[info.rank - 1] = info;
    // erst melden, wenn alle Ränge dieser Tiefe da sind
    if (info.rank !== job.count) return;
    job.full = job.lines.filter(Boolean);
    if (!job.aborted && job.onInfo) job.onInfo(job.full);
  }

  // Suche starten. fen = Anfang, moves = Züge bis zur Stellung (damit Stockfish Wiederholungen kennt); movetime in ms oder depth; multipv = Anzahl Züge; elo = Spielstärke begrenzen (1320–3190)
  search({ fen, moves = [], multipv = 1, movetime = 0, depth = 0, elo = 0, moveCount = multipv, onInfo = null }) {
    if (this.failed) return Promise.reject(this.failed);
    return new Promise((resolve, reject) => {
      const job = { fen, moves, multipv, movetime, depth, elo, onInfo, resolve, reject, lines: [], aborted: false, count: Math.min(multipv, moveCount) };
      if (this.next) this.next.resolve({ lines: [], best: null, aborted: true });
      this.next = job;
      if (this.job) this.stop(); else this.startNext();
    });
  }

  // laufende Suche abbrechen; ihr Versprechen löst sich mit aborted: true auf
  stop() {
    if (this.job && !this.job.aborted) { this.job.aborted = true; this.send('stop'); }
  }

  // alles abbrechen, auch die wartende Suche
  cancel() {
    if (this.next) { this.next.resolve({ lines: [], best: null, aborted: true }); this.next = null; }
    this.stop();
  }

  setOption(name, value) {
    if (this.options[name] === value) return;
    this.options[name] = value;
    this.send(`setoption name ${name} value ${value}`);
  }

  async startNext() {
    if (this.job || !this.next) return;
    const job = this.next;
    this.next = null;
    this.job = job;
    try { await this.ready; } catch { return; }
    if (job.aborted) {
      this.job = null;
      job.resolve({ lines: [], best: null, aborted: true });
      this.startNext();
      return;
    }
    this.setOption('MultiPV', job.multipv);
    this.setOption('UCI_LimitStrength', job.elo > 0);
    if (job.elo) this.setOption('UCI_Elo', job.elo);
    this.send(`position fen ${job.fen}${job.moves.length ? ` moves ${job.moves.join(' ')}` : ''}`);
    this.send(job.depth ? `go depth ${job.depth}` : `go movetime ${job.movetime || 1000}`);
  }
}
