// Datenmodell von Fachwerker Web (ebenes Fachwerk aus Pendelstäben, Einzelkräfte an Knoten).
// Läuft ohne DOM (Node-Tests). Alle Längen in m, Kräfte in kN, Winkel in Grad.
//
// model = {
//   v: 1,
//   title: '',
//   nodes:    [{ id, x, z, name }],          x nach rechts, z nach OBEN (m); name '' = automatisch (1, 2 … oder I, II …)
//   bars:     [{ id, a, b, name }],          a, b = Knoten-IDs; name '' = automatisch (S1, S2 …)
//   supports: [{ node, kind, side }],        kind 'fest' (x und z) | 'los'; side 'unten'|'oben'|'links'|'rechts'
//                                            Loslager unten/oben nimmt nur z auf, links/rechts (Wandlager) nur x.
//   loads:    [{ id, node, F, angle, name, pull? }] F in kN (> 0), angle = WIRKrichtung, mathematisch positiv ab +x
//                                            (z oben): 270 = nach unten, 90 = nach oben, 0 = nach rechts, 180 = nach links.
//                                            pull: true = Pfeil beginnt am Knoten („zieht“, Kurs: „vom Knoten weg“),
//                                            sonst Spitze am Knoten („drückt“) – nur Zeichnung, nicht Rechnung.
// }
// IDs sind ganze Zahlen ≥ 0 und bleiben beim Löschen anderer Elemente gleich (Verweise, Desktop-Datei).
// Angezeigt wird die Position in der Liste + 1 (keine Lücken nach dem Löschen).
import { THIN } from '../shared/format.js';

export const LIMITS = { nodes: 200, bars: 500, supports: 200, loads: 400, name: 24, title: 120, coord: 1e5, force: 1e9 };
export const SUPPORT_KINDS = ['fest', 'los'];
export const SIDES = ['unten', 'oben', 'links', 'rechts'];
// Kleinster Abstand zweier Knoten (m): darunter gelten sie als gleich (Desktop 1e-6 px ≈ 2.5e-8 m)
export const SAME_POINT = 1e-6;

export function emptyModel() {
  return { v: 1, title: '', nodes: [], bars: [], supports: [], loads: [] };
}

export const clone = (model) => JSON.parse(JSON.stringify(model));

// ---------------------------------------------------------------- Lager

export const reactsX = (support) => support.kind === 'fest' || support.side === 'links' || support.side === 'rechts';
export const reactsZ = (support) => support.kind === 'fest' || support.side === 'unten' || support.side === 'oben';
export const reactionCount = (support) => (reactsX(support) ? 1 : 0) + (reactsZ(support) ? 1 : 0);

// ---------------------------------------------------------------- Lasten

// Komponenten der Last in kN (fx nach rechts, fz nach oben). Richtungen auf ganze 90° exakt (kein 6e-17).
export function loadComponents(load) {
  const a = normAngle(load.angle);
  const F = load.F;
  const exact = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[a];
  if (exact) return { fx: F * exact[0], fz: F * exact[1] };
  const r = (a * Math.PI) / 180;
  return { fx: F * Math.cos(r), fz: F * Math.sin(r) };
}

// Winkel auf [0, 360), Rauschen nahe ganzer Grad entfernt
export function normAngle(angle) {
  let a = Number(angle) % 360;
  if (a < 0) a += 360;
  const r = Math.round(a);
  if (Math.abs(a - r) < 1e-9) a = r % 360;
  return a;
}

// Richtung aus Komponenten (für Eingabe Fx/Fz und Ziehen in der Skizze)
export function loadFromComponents(fx, fz) {
  const F = Math.hypot(fx, fz);
  return { F, angle: F > 0 ? normAngle((Math.atan2(fz, fx) * 180) / Math.PI) : 270 };
}

// ---------------------------------------------------------------- Geometrie

export function nodeMap(model) {
  const map = new Map();
  for (const node of model.nodes) map.set(node.id, node);
  return map;
}

export function indexMap(list) {
  const map = new Map();
  list.forEach((item, i) => map.set(item.id, i));
  return map;
}

// Stab von a nach b: Komponenten, Länge, Richtungskosinus (z oben)
export function barGeometry(model, bar, nodes = nodeMap(model)) {
  const A = nodes.get(bar.a);
  const B = nodes.get(bar.b);
  if (!A || !B) return null;
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const L = Math.hypot(dx, dz);
  return { dx, dz, L, cos: L > 0 ? dx / L : NaN, sin: L > 0 ? dz / L : NaN };
}

// Stäbe am Knoten in Listenreihenfolge
export function barsAtNode(model, nodeId) {
  return model.bars.filter((bar) => bar.a === nodeId || bar.b === nodeId);
}

export const otherEnd = (bar, nodeId) => (bar.a === nodeId ? bar.b : bar.a);

export function nextId(list) {
  let max = -1;
  for (const item of list) if (item.id > max) max = item.id;
  return max + 1;
}

// ---------------------------------------------------------------- Namen

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function roman(n) {
  let out = '';
  let rest = Math.max(0, Math.floor(n));
  for (const [value, sign] of ROMAN) {
    while (rest >= value) {
      out += sign;
      rest -= value;
    }
  }
  return out;
}

// Reine Zahlennamen („1“, „12“, „3'“) erscheinen mit roman als I, XII, III' (Prüfrunde 05.12.: alle Beispiele haben
// solche Namen, das Häkchen wirkte sonst nie). Nur die Anzeige: Datei und Link behalten den Namen.
export function romanName(name) {
  const m = /^([1-9]\d{0,2})(['′’]*)$/.exec(String(name ?? ''));
  return m ? roman(Number(m[1])) + m[2] : name;
}

// Anzeige-Namen. options.roman: Knoten als I, II, III … (ohne Namen und mit reinem Zahlennamen)
export function nodeLabel(model, nodeId, { roman: useRoman = false } = {}) {
  const i = model.nodes.findIndex((node) => node.id === nodeId);
  if (i < 0) return '?';
  const name = model.nodes[i].name;
  if (name) {
    if (!useRoman) return name;
    const shown = romanName(name);
    // heisst ein anderer Knoten ausdrücklich so (z. B. „IV“ neben „4“), bleibt die Zahl
    return shown !== name && model.nodes.some((node) => node.name === shown) ? name : shown;
  }
  const auto = useRoman ? roman(i + 1) : String(i + 1);
  // Trägt ein anderer Knoten diesen Namen (ausdrücklich oder als römische Zahl angezeigt), nicht doppelt vergeben
  return model.nodes.some((node) => node.name === auto || (useRoman && node.name && romanName(node.name) === auto)) ? `K${i + 1}` : auto;
}

export function barLabel(model, barId) {
  const i = model.bars.findIndex((bar) => bar.id === barId);
  if (i < 0) return '?';
  if (model.bars[i].name) return model.bars[i].name;
  const auto = `S${i + 1}`;
  // Heisst ein anderer Stab „S1“, „S_1“ oder „1“ (im Lösungsweg ebenfalls S₁), nicht doppelt vergeben: dann „St1“
  const number = String(i + 1);
  const taken = model.bars.some((bar) => bar.name && (bar.name === auto || bar.name === number || bar.name === `S_${number}`));
  return taken ? `St${number}` : auto;
}

export function loadLabel(model, loadId) {
  const i = model.loads.findIndex((load) => load.id === loadId);
  if (i < 0) return '?';
  return model.loads[i].name || `F${i + 1}`;
}

// Lager heissen A, B, C … nach ihrer Lage von links nach rechts (bei gleichem x von unten nach oben), wie in
// StatiCulator Web; die Reaktionen A_x, A_z, B_z … Liefert je model.supports-Index den Buchstaben.
export function supportLetters(model) {
  const nodes = nodeMap(model);
  const order = model.supports.map((s, i) => ({ i, n: nodes.get(s.node) })).filter((e) => e.n);
  order.sort((p, q) => (Math.abs(p.n.x - q.n.x) > SAME_POINT ? p.n.x - q.n.x : p.n.z - q.n.z) || p.i - q.i);
  const letters = model.supports.map(() => '?');
  order.forEach((e, rank) => {
    letters[e.i] = rank < 26 ? String.fromCharCode(65 + rank) : `A${rank - 25}`;
  });
  return letters;
}

// Name für TeX: „O1“ → O_{1}, „D1'“ → D_{1}', „V12“ → V_{12}, „III“ → \mathrm{III}, reine Zahl „130“ → S_{130}
export function texLabel(text) {
  const t = String(text ?? '').trim();
  // ^ und ~ als Zeichen (\^{}, \~{}), sonst liest KaTeX sie als Akzent über dem nächsten Zeichen
  const esc = (s) => s.replace(/[\\{}$&#^_%~]/g, (c) => (c === '\\' ? '\\backslash ' : c === '^' || c === '~' ? `\\${c}{}` : `\\${c}`));
  if (/^\d+$/.test(t)) return `S_{${t}}`;
  let m = t.match(/^([A-Za-z]+)_?(\d+)('*)$/);
  if (m) return `${m[1].length > 1 ? `\\mathrm{${m[1]}}` : m[1]}_{${m[2]}}${m[3]}`;
  m = t.match(/^([A-Za-z]+)_\{?([A-Za-z0-9,]+)\}?$/);
  if (m) return `${m[1].length > 1 ? `\\mathrm{${m[1]}}` : m[1]}_{${m[2]}}`;
  return `\\mathrm{${esc(t)}}`;
}

// ---------------------------------------------------------------- Tausendertrennung

// Tausendertrennung wie in den Tabellen (shared/format.js grouped: schmales geschütztes Leerzeichen U+202F ab 1 000) für
// eine schon formatierte Zahl: „1234.50“ → „1 234.50“, „−12500“ → „−12 500“. Dezimalen, kleinere Zahlen und Text ohne
// Zahl am Anfang bleiben, wie sie sind.
const GROUPS = /\B(?=(\d{3})+(?!\d))/g;
export const groupText = (text) => String(text).replace(/^([-−+]?)(\d{4,})/, (m, sign, int) => `${sign}${int.replace(GROUPS, THIN)}`);

// Dieselbe Trennung in TeX wie in BeamSmith Web (EI, Querschnittswerte): „\,“ zwischen den Dreiergruppen, „1234.56“ →
// „1\,234.56“. Für ganze Formelzeilen: Getrennt wird jede Zahl ab 1 000, nicht aber Indizes (_{1234}, ^{…}), die
// Argumente von \text, \mathrm, \htmlData und \color (Markierungen wie term=…, Farben wie #15803d), Ziffern direkt hinter
// einem Buchstaben (x2) und Dezimalen. Zweimal angewendet ändert sich nichts. relation() (shared/steps.js) bekommt
// vorher die reine Zahl; erst die fertige Zeile wird so geschrieben.
const TEX_VERBATIM = new Set(['text', 'mathrm', 'htmlData', 'color', 'textcolor', 'operatorname', 'begin', 'end']);
export function groupTex(source) {
  const s = String(source);
  // Ende der Klammergruppe ab s[from] === '{' (maskierte Klammern \{ \} zählen nicht)
  const groupEnd = (from) => {
    let depth = 0;
    for (let k = from; k < s.length; k++) {
      if (s[k] === '\\') k++;
      else if (s[k] === '{') depth++;
      else if (s[k] === '}' && --depth === 0) return k + 1;
    }
    return s.length;
  };
  let out = '';
  let prev = ''; // zuletzt übernommenes Zeichen ausserhalb von Befehlen ('' nach einem Befehl)
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const word = /^\\([a-zA-Z]+|[\s\S])/.exec(s.slice(i, i + 40)) || ['\\', ''];
      out += word[0];
      i += word[0].length;
      prev = '';
      if (TEX_VERBATIM.has(word[1])) {
        while (s[i] === ' ') out += s[i++];
        if (s[i] === '{') {
          const end = groupEnd(i);
          out += s.slice(i, end);
          i = end;
        }
      }
      continue;
    }
    if (c === '_' || c === '^') {
      out += c;
      i++;
      while (s[i] === ' ') out += s[i++];
      if (s[i] === '{') {
        const end = groupEnd(i);
        out += s.slice(i, end);
        i = end;
      } else if (i < s.length && s[i] !== '\\') {
        out += s[i++];
      }
      prev = '';
      continue;
    }
    if (c >= '0' && c <= '9') {
      const run = /^\d+/.exec(s.slice(i))[0];
      out += run.length >= 4 && !/[A-Za-z.]/.test(prev) ? run.replace(GROUPS, '\\,') : run;
      i += run.length;
      prev = run[run.length - 1];
      continue;
    }
    out += c;
    prev = c;
    i++;
  }
  return out;
}

// ---------------------------------------------------------------- Eingabe prüfen

// Liefert Eingabefehler ohne Text (die Oberfläche übersetzt): [{ code, kind, id, params }]
// kind: 'node' | 'bar' | 'support' | 'load' – das Element, das markiert wird.
export function inputIssues(model) {
  const issues = [];
  const nodes = nodeMap(model);
  const seenPair = new Map();
  // Werte über den Grenzen (LIMITS): rot melden (sanitizeModel behält sie bis 1e15 als Wert, darüber als NaN)
  const tooBig = (value, limit) => typeof value === 'number' && Math.abs(value) > limit;
  for (let i = 0; i < model.nodes.length; i++) {
    const n = model.nodes[i];
    if (!Number.isFinite(n.x) || !Number.isFinite(n.z)) issues.push({ code: 'nodeCoord', kind: 'node', id: n.id, params: { field: Number.isFinite(n.x) ? 'z' : 'x' } });
    if (tooBig(n.x, LIMITS.coord) || tooBig(n.z, LIMITS.coord)) issues.push({ code: 'nodeRange', kind: 'node', id: n.id, params: { field: tooBig(n.x, LIMITS.coord) ? 'x' : 'z' } });
    for (let j = 0; j < i; j++) {
      const m = model.nodes[j];
      if (Math.abs(n.x - m.x) <= SAME_POINT && Math.abs(n.z - m.z) <= SAME_POINT) {
        issues.push({ code: 'nodeSame', kind: 'node', id: n.id, params: { other: m.id } });
        break;
      }
    }
  }
  for (const bar of model.bars) {
    if (!nodes.has(bar.a) || !nodes.has(bar.b)) {
      issues.push({ code: 'barNode', kind: 'bar', id: bar.id });
      continue;
    }
    if (bar.a === bar.b) {
      issues.push({ code: 'barSelf', kind: 'bar', id: bar.id });
      continue;
    }
    const g = barGeometry(model, bar, nodes);
    // ungültige Koordinate (NaN) meldet schon der Knoten – keine Folgefehler „Länge 0“ an seinen Stäben
    if (Number.isFinite(g.L) && !(g.L > SAME_POINT)) issues.push({ code: 'barZero', kind: 'bar', id: bar.id });
    const key = bar.a < bar.b ? `${bar.a}-${bar.b}` : `${bar.b}-${bar.a}`;
    if (seenPair.has(key)) issues.push({ code: 'barDouble', kind: 'bar', id: bar.id, params: { other: seenPair.get(key) } });
    else seenPair.set(key, bar.id);
  }
  // Knoten liegt auf einem Stab, ohne angeschlossen zu sein (Gurt durchgehend gezeichnet): Stab dort teilen
  for (const node of model.nodes) {
    for (const bar of model.bars) {
      if (bar.a === node.id || bar.b === node.id) continue;
      const A = nodes.get(bar.a);
      const B = nodes.get(bar.b);
      if (!A || !B) continue;
      const dx = B.x - A.x;
      const dz = B.z - A.z;
      const L2 = dx * dx + dz * dz;
      if (!(L2 > 0)) continue;
      const t = ((node.x - A.x) * dx + (node.z - A.z) * dz) / L2;
      if (t <= 1e-9 || t >= 1 - 1e-9) continue;
      const dist = Math.abs((node.x - A.x) * dz - (node.z - A.z) * dx) / Math.sqrt(L2);
      if (dist <= SAME_POINT) {
        issues.push({ code: 'nodeOnBar', kind: 'node', id: node.id, params: { other: bar.id } });
        break;
      }
    }
  }
  const supported = new Set();
  model.supports.forEach((s, i) => {
    if (!nodes.has(s.node)) issues.push({ code: 'supportNode', kind: 'support', id: i });
    else if (supported.has(s.node)) issues.push({ code: 'supportDouble', kind: 'support', id: i });
    supported.add(s.node);
  });
  for (const load of model.loads) {
    if (!nodes.has(load.node)) issues.push({ code: 'loadNode', kind: 'load', id: load.id });
    // Betrag und Winkel getrennt: die Meldung nennt das Feld, und nur dieses wird rot (TX-1)
    if (!Number.isFinite(load.F)) issues.push({ code: 'loadValue', kind: 'load', id: load.id });
    if (!Number.isFinite(load.angle)) issues.push({ code: 'loadAngle', kind: 'load', id: load.id });
    if (tooBig(load.F, LIMITS.force)) issues.push({ code: 'loadRange', kind: 'load', id: load.id });
  }
  return issues;
}

// ---------------------------------------------------------------- Bereinigen (Link, Speicher, Datei)

// Zahl eines Eingabefelds (x, z, F, Winkel): gültig → Wert. null (so speichert JSON eine ungültige Eingabe, NaN) und
// Werte über der Grenze → NaN bzw. der Wert selbst bis 1e15: Das Element bleibt erhalten und inputIssues meldet das Feld
// rot, statt dass es nach dem Neuladen oder im Link still fehlt (RE-3). Text und andere Typen gelten als fremde
// Daten (undefined): das Element fällt weg wie bisher.
const entry = (value, limit) => {
  if (value === null) return NaN;
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  if (Math.abs(value) <= limit) return value;
  return Math.abs(value) <= 1e15 ? value : NaN;
};
const int = (value) => (Number.isInteger(value) && value >= 0 && value < 1e7 ? value : null);
// Texte gekürzt und ohne Leerzeichen am Rand (die Desktop-App lehnt Namen mit Rand-Leerzeichen ab)
const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max).trim() : '');

// Nimmt nur bekannte Felder mit gültigen Typen; ungültige Einträge fallen weg. Liefert null, wenn raw kein Modell ist.
export function sanitizeModel(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.nodes) || !Array.isArray(raw.bars)) return null;
  const model = emptyModel();
  model.title = str(raw.title, LIMITS.title);
  const ids = new Set();
  for (const n of raw.nodes.slice(0, LIMITS.nodes)) {
    const id = int(n && n.id);
    const x = entry(n && n.x, LIMITS.coord);
    const z = entry(n && n.z, LIMITS.coord);
    if (id === null || x === undefined || z === undefined || ids.has(id)) continue;
    ids.add(id);
    model.nodes.push({ id, x, z, name: str(n.name, LIMITS.name) });
  }
  const barIds = new Set();
  for (const b of raw.bars.slice(0, LIMITS.bars)) {
    const id = int(b && b.id);
    const a = int(b && b.a);
    const c = int(b && b.b);
    if (id === null || a === null || c === null || barIds.has(id) || !ids.has(a) || !ids.has(c)) continue;
    barIds.add(id);
    model.bars.push({ id, a, b: c, name: str(b.name, LIMITS.name) });
  }
  for (const s of (Array.isArray(raw.supports) ? raw.supports : []).slice(0, LIMITS.supports)) {
    const node = int(s && s.node);
    if (node === null || !ids.has(node)) continue;
    if (!SUPPORT_KINDS.includes(s.kind) || !SIDES.includes(s.side)) continue;
    if (model.supports.some((other) => other.node === node)) continue;
    model.supports.push({ node, kind: s.kind, side: s.side });
  }
  const loadIds = new Set();
  for (const l of (Array.isArray(raw.loads) ? raw.loads : []).slice(0, LIMITS.loads)) {
    const id = int(l && l.id);
    const node = int(l && l.node);
    const F = entry(l && l.F, LIMITS.force);
    const rawAngle = entry(l && l.angle, 1e6);
    // Winkel über 1e6° sind keine Eingabe, sondern fremde Daten: ungültig
    const angle = Number.isFinite(rawAngle) && Math.abs(rawAngle) > 1e6 ? NaN : rawAngle;
    if (id === null || node === null || F === undefined || angle === undefined || loadIds.has(id) || !ids.has(node)) continue;
    loadIds.add(id);
    const load = { id, node, F, angle: Number.isFinite(angle) ? normAngle(angle) : NaN, name: str(l.name, LIMITS.name) };
    if (l.pull === true) load.pull = true;
    model.loads.push(load);
  }
  return model;
}

// Stabiler Schlüssel für „Zuletzt“ und Vergleiche (ohne Titel)
export function modelKey(model) {
  const r = (v) => Math.round(v * 1e6) / 1e6;
  return JSON.stringify([
    model.nodes.map((n) => [n.id, r(n.x), r(n.z), n.name]),
    model.bars.map((b) => [b.id, b.a, b.b, b.name]),
    model.supports.map((s) => [s.node, s.kind, s.side]),
    model.loads.map((l) => [l.id, l.node, r(l.F), r(l.angle), l.name, l.pull ? 1 : 0]),
  ]);
}
