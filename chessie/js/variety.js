// Damit die Stimme sich nicht dauernd wiederholt: Sie merkt sich für die laufende Partie, was sie schon gesagt hat, und
// nimmt von gleichwertigen Sätzen den, der am längsten nicht dran war. Lehrsätze, die in dieser Partie schon in jeder
// Fassung kamen, lässt sie von selbst weg. Unter gleich oft gehörten wählt sie zufällig, damit keine feste Reihenfolge
// entsteht, aber nie den, der eben erst kam. Rein, ohne DOM (tests-core.js).
import { LEADS, TAILS, OTHERS } from './phrases.js';

// Gründe, die in jeder Partie oft vorkommen; alles andere (Gewinn, Gabel, Matt, gerettete Figur …) sagt sie jedes Mal
const TEXTBOOK = new Set(['develop', 'center', 'castle', 'trade', 'quiet', 'lost', 'doomed', 'king', 'evade', 'check']);
// nach einem zwingenden Grund ist Schluss
const SHARP = new Set(['mate', 'forced-mate', 'fork', 'wins']);
export const isSharp = (why) => SHARP.has(why[0]?.kind);

// Satzstellungen für den besten Zug, wenn nichts vorausging. Der Zug allein wäre unklar: Es könnte der des Gegners sein
const SHAPES = ['before', 'before', 'after'];

const versions = (text) => [text, ...(OTHERS[text] || [])];

export class Variety {
  heard = new Map();          // Satz → wie oft in dieser Partie
  lately = new Map();         // Satz → wann zuletzt (laufende Nummer)
  said = 0;
  chosen = new Set();         // für die Ansage ausgesucht, die gerade entsteht: kein Satz zweimal darin
  turn = 0;                   // wie oft der beste Zug schon genannt wurde

  // random: für die Tests ersetzbar
  constructor(random = Math.random) { this.random = random; }

  clear() { this.heard.clear(); this.lately.clear(); this.chosen.clear(); this.turn = 0; }
  begin() { this.chosen.clear(); }      // eine neue Ansage entsteht
  note(texts) { for (const text of texts) { this.heard.set(text, (this.heard.get(text) || 0) + 1); this.lately.set(text, ++this.said); } }
  times(text) { return (this.heard.get(text) || 0) + (this.chosen.has(text) ? 1 : 0); }

  // der am wenigsten gehörte Satz. Zu Beginn der Partie die erste Fassung, sonst bei Gleichstand ein zufälliger, aber nicht
  // der zuletzt gehörte
  pick = (list) => {
    const least = Math.min(...list.map((text) => this.times(text)));
    let ties = list.filter((text) => this.times(text) === least);
    if (ties.length > 1) { const last = Math.max(...ties.map((text) => this.lately.get(text) || 0)); if (last) ties = ties.filter((text) => (this.lately.get(text) || 0) !== last); }
    const text = list.every((other) => !this.times(other)) ? list[0] : ties[Math.floor(this.random() * ties.length)];
    this.chosen.add(text);
    return text;
  };

  // jeden Baustein in einer Fassung, die länger nicht dran war; zwei Gründe nacheinander fangen möglichst verschieden an;
  // said: der Satz, der schon davor steht
  vary = (texts, said = '') => {
    let before = said.split(' ')[0];
    return texts.map((text) => {
      const all = versions(text), fresh = all.filter((version) => version.split(' ')[0] !== before);
      const chosen = this.pick(fresh.length ? fresh : all);
      before = chosen.split(' ')[0];
      return chosen;
    });
  };

  // Was den besten Zug umrahmt: [davor, danach]. Ging schon etwas voraus (Drohung, Fehler) oder hat man gefragt, steht
  // immer ein Anfang davor. leads, tails: die Anfänge und Schlüsse, die passen (LEADS.against nach einer Drohung,
  // LEADS.w | LEADS.b in der Analyse); advice.js wählt sie aus
  frame(needed, leads = LEADS.best, tails = TAILS) {
    const shape = needed || !LEADS.best.includes(leads[0]) || !tails.length ? 'before' : SHAPES[this.turn % SHAPES.length];
    return [shape === 'before' ? [this.pick(leads)] : [], shape === 'after' ? [this.pick(tails)] : []];
  }

  // why: Gründe aus explain.js; asked: danach gefragt, dann immer ausführlich
  reasons(why, asked, said) {
    const fresh = asked ? why : why.filter(({ kind, say }) => !TEXTBOOK.has(kind) || say.some((text) => versions(text).some((version) => !this.times(version))));
    return this.vary(fresh.slice(0, asked && !isSharp(why) ? 2 : 1).flatMap(({ say }) => say), said);
  }
}
