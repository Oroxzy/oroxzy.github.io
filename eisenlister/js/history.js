// Rückgängig/Wiederholen: Schnappschüsse (JSON-Text) mit Bündelung beim Tippen und Ziehen – aus Fachwerker Web.
// Tippen im selben Feld innerhalb von 4 s oder Änderungen kürzer als 250 ms hintereinander ergeben einen Schritt.
export class HistoryStack {
  constructor({ limit = 100, sameKeyMs = 4000, burstMs = 250 } = {}) {
    this.limit = limit;
    this.sameKeyMs = sameKeyMs;
    this.burstMs = burstMs;
    this.reset(null);
  }

  reset(snapshot) {
    this.undoList = [];
    this.redoList = [];
    this.current = snapshot;
    this.lastChange = 0;
    this.lastKey = null;
  }

  get canUndo() { return this.undoList.length > 0; }

  get canRedo() { return this.redoList.length > 0; }

  // neuer Stand; key: Herkunft (Feld) zum Zusammenfassen. Liefert true, wenn ein Schritt entstand oder wuchs.
  record(snapshot, key = null, time = Date.now()) {
    if (this.current === null) {
      this.current = snapshot;
      return false;
    }
    if (snapshot === this.current) return false;
    const since = time - this.lastChange;
    const merge = since < this.burstMs || (key !== null && key === this.lastKey && since < this.sameKeyMs);
    if (!merge) {
      this.undoList.push(this.current);
      if (this.undoList.length > this.limit) this.undoList.shift();
    }
    this.lastChange = time;
    this.lastKey = key;
    this.redoList = [];
    this.current = snapshot;
    return true;
  }

  // die nächste Änderung beginnt einen eigenen Schritt (z. B. nach dem Loslassen beim Ziehen)
  seal() {
    this.lastChange = 0;
    this.lastKey = null;
  }

  // Stand merken und später genau so zurückholen (abgebrochenes Ziehen: kein Schritt, Wiederholen bleibt)
  mark() {
    return { undo: this.undoList.slice(), redo: this.redoList.slice(), current: this.current, lastChange: this.lastChange, lastKey: this.lastKey };
  }

  rollback(m) {
    if (!m) return;
    this.undoList = m.undo;
    this.redoList = m.redo;
    this.current = m.current;
    this.lastChange = m.lastChange;
    this.lastKey = m.lastKey;
  }

  undo() {
    if (!this.undoList.length) return null;
    this.redoList.push(this.current);
    this.current = this.undoList.pop();
    this.lastChange = 0;
    this.lastKey = null;
    return this.current;
  }

  redo() {
    if (!this.redoList.length) return null;
    this.undoList.push(this.current);
    this.current = this.redoList.pop();
    this.lastChange = 0;
    this.lastKey = null;
    return this.current;
  }
}
