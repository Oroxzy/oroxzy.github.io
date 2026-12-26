// Datenmodell von Eisenlister Web (ohne DOM).
//
//   Datei    { format: 'eisenlister', v: 1, projekt }
//   Projekt  { id, objekt, adresse, verfasser, unternehmer, listen: [Liste] }   höchstens 50 Listen, die App zeigt eine davon
//            verfasser = Projektverfasser (Firma, Adresse, Telefon/Mail) für das Deckblatt (RL 4.2.1)
//   Liste    { id, art, listeNr, planNr, rev, datum, bauteil, sorte, gez, gepr, liefertermin, beton, bemerkung,
//              status, abgegebenAm, abgabeStand,
//              positionen: [Position], matten: [Matte], zubehoer: [Zubehoer], revisionen: [Revision] }
//            art = 'staebe' (Betonstahlliste) oder 'matten' (Mattenliste, RL 4.2.3: Matten auf eigener Liste);
//            eine Mattenliste hat ihre Positionen in matten (matten.js), positionen bleibt leer;
//            beton = Betonvolumen in m³ als Text, auch als Rechnung (gehalt.js: Bewehrungsgehalt)
//            status = '' (in Arbeit) oder 'abgegeben'; abgegebenAm = 'JJJJ-MM-TT'; abgabeStand = Fingerabdruck der
//            Positionen, Matten und des Zubehörs bei der Abgabe (revision.js contentStamp: «seither geändert»)
//            liefertermin bleibt Freitext; termin.js erkennt darin ein Datum oder eine KW
//   Revision { id, index, datum, text, gez, basis: { positionen, matten, zubehoer } }   basis = Stand beim Anlegen (revision.js)
//   Position { id, pos, stk, ds, rolle, form: { vorlage, params, schenkel: [{ L, A, R? }] }, bemerkung }
//            rolle = 'd3' | 'd1' | 'd2' oder eigener Rollendurchmesser in mm (Zahl); R = abweichende Rolle der Biegung
//            nach diesem Schenkel (gleiche Werte; fehlt = wie die Position)
//   Zubehoer { id, art, hoehe, stk, bemerkung }       hoehe in mm
//
// Längen in mm, Winkel in Grad. sanitizeModel() nimmt nur bekannte Felder mit Grenzen an (Dateien, Links, Speicher).
import { SORTEN, sanitizeRoll } from './rebar-core.js';
import { templateById, matchTemplate } from './shapes.js';
import { sanitizeMatte } from './matten.js';

export const FORMAT = 'eisenlister';
export const VERSION = 1;
export const LIMITS = { positionen: 999, schenkel: 30, zubehoer: 50, text: 200, langtext: 2000, laenge: 20000, stk: 99999, revisionen: 30 };
export const ZUBEHOER_ARTEN = ['DK ohne Fuss', 'DK mit Fuss', 'Stützbügel', 'Anderes'];

export function newId() {
  try {
    if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID().slice(0, 8);
  } catch {
    // ohne Krypto-Schnittstelle: Zufall
  }
  return Math.random().toString(36).slice(2, 10);
}

const today = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

export function createPosition(over = {}) {
  return {
    id: newId(),
    pos: 1,
    stk: 2,
    ds: 10,
    rolle: 'd3',
    form: { vorlage: 'gerade', params: { A: 3000 }, schenkel: [{ L: 3000, A: 0 }] },
    bemerkung: '',
    ...over,
  };
}

// Felder in derselben Reihenfolge wie sanitizeListe: sonst hätte eine neue Liste ein anderes JSON als dieselbe Liste
// nach dem Neuladen (gälte als «ungesichert», Speichern in den Team-Ordner sähe eine Änderung)
export function createListe(over = {}) {
  return {
    id: newId(),
    listeNr: '',
    planNr: '',
    rev: '',
    datum: today(),
    bauteil: '',
    gez: '',
    gepr: '',
    liefertermin: '',
    beton: '',
    sorte: 'B500B',
    bemerkung: '',
    status: '',
    abgegebenAm: '',
    abgabeStand: '',
    positionen: [],
    art: 'staebe',
    matten: [],
    zubehoer: [],
    revisionen: [],
    ...over,
  };
}

// Projekt-id: die volle UUID (36 Zeichen) – sie ist Schlüssel der Bibliothek, des Datei-Verweises und der Sperre pro
// Tab; 8 Zeichen wie bei Positionen wären bei Tausenden Projekten in einem Team-Ordner zu knapp
export function newProjectId() {
  try {
    if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    // ohne Krypto-Schnittstelle: Zufall
  }
  return `${newId()}-${newId()}-${newId()}`;
}

export function createProjekt(over = {}) {
  return { id: newProjectId(), objekt: '', adresse: '', verfasser: '', unternehmer: '', listen: [createListe()], ...over };
}

export function createModel() {
  return { format: FORMAT, v: VERSION, projekt: createProjekt() };
}

// ---------- Bereinigen ----------

// nur Text und Zahlen gelten (ein Objekt aus einer fremden Datei würde sonst zu «[object Object]»)
const text = (value, max = LIMITS.text) => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, max);
const num = (value, min, max, fallback) => {
  // null, '', true oder [5] sind keine Zahl (Number() machte daraus 0, 1 bzw. 5)
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
// Kein Name aus Object.prototype als id («__proto__», «constructor», «toString» …): als Schlüssel eines gewöhnlichen
// Objekts setzte «__proto__» den Prototyp («Anheften» ging still verloren, X-3), die anderen galten schon als vorhanden
// (Warnband «in keiner Sicherung» übersah das Projekt, Wahl beim Zusammenführen übergangen; Gesamtprüfung 26.12.2026,
// Sicherheit G-1/G-2) – newId erzeugt keinen davon
export const eigeneId = (value) => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) && !(value in Object.prototype);
const id = (value) => (eigeneId(value) ? value : newId());

function sanitizeSchenkel(list) {
  if (!Array.isArray(list)) return [];
  const legs = list.slice(0, LIMITS.schenkel);
  return legs.map((s, i) => {
    const leg = {
      L: Math.round(num(s && s.L, 0, LIMITS.laenge, 0)),
      A: Math.round(num(s && s.A, -180, 180, 0) * 10) / 10,
    };
    // Rolle nur an Schenkeln mit einer Biegung danach (nicht am letzten)
    const R = s && i < legs.length - 1 ? sanitizeRoll(s.R, null) : null;
    if (R !== null) leg.R = R;
    return leg;
  });
}

function sanitizeParams(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return null;
  const out = {};
  for (const [key, value] of Object.entries(params).slice(0, 20)) {
    if (!/^[A-Za-zα-ω]{1,3}\d?$/.test(key)) continue;
    const n = Number(value);
    if (Number.isFinite(n)) out[key] = Math.min(LIMITS.laenge, Math.max(-360, n));
  }
  return out;
}

export function sanitizePosition(p, index = 0) {
  const src = p && typeof p === 'object' ? p : {};
  const form = src.form && typeof src.form === 'object' ? src.form : {};
  const ds = Number(src.ds);
  const out = {
    id: id(src.id),
    pos: Math.round(num(src.pos, 1, 99999, index + 1)),
    stk: Math.round(num(src.stk, 0, LIMITS.stk, 1)),
    ds: Number.isFinite(ds) && ds > 0 && ds <= 60 ? ds : 10,
    rolle: sanitizeRoll(src.rolle, 'd3'),
    form: {
      vorlage: typeof form.vorlage === 'string' && /^[\w-]{1,40}$/.test(form.vorlage) ? form.vorlage : null,
      params: sanitizeParams(form.params),
      schenkel: sanitizeSchenkel(form.schenkel),
    },
    bemerkung: text(src.bemerkung),
  };
  // Vorlage nur, wenn die Schenkel wirklich dazu passen (sonst freie Form); Parameter aus den Schenkeln vervollständigen
  if (out.form.vorlage) {
    const tpl = templateById(out.form.vorlage);
    const params = tpl ? matchTemplate(tpl, out.form.schenkel) : null;
    if (params) out.form.params = params;
    else { out.form.vorlage = null; out.form.params = null; }
  }
  return out;
}

export function sanitizeZubehoer(z) {
  const src = z && typeof z === 'object' ? z : {};
  return {
    id: id(src.id),
    art: text(src.art, 60) || 'DK ohne Fuss',
    hoehe: Math.round(num(src.hoehe, 0, 5000, 0)),
    stk: Math.round(num(src.stk, 0, LIMITS.stk, 0)),
    bemerkung: text(src.bemerkung),
  };
}

// JJJJ-MM-TT und ein Tag, den es gibt (nicht «2026-13-45»)
export function validIsoDate(v) {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

export function sanitizeListe(l) {
  const src = l && typeof l === 'object' ? l : {};
  const fields = ['listeNr', 'planNr', 'rev', 'datum', 'bauteil', 'gez', 'gepr', 'liefertermin'];
  const out = { id: id(src.id) };
  for (const key of fields) out[key] = text(src[key]);
  out.beton = text(src.beton, 60);
  out.sorte = SORTEN.includes(src.sorte) ? src.sorte : (text(src.sorte, 20) || 'B500B');
  out.bemerkung = text(src.bemerkung, LIMITS.langtext);
  // Status der Liste: nur «abgegeben» gilt, sonst in Arbeit (ohne Datum und Fingerabdruck)
  out.status = src.status === 'abgegeben' ? 'abgegeben' : '';
  out.abgegebenAm = out.status && validIsoDate(src.abgegebenAm) ? src.abgegebenAm : '';
  out.abgabeStand = out.status && typeof src.abgabeStand === 'string' && /^[0-9a-z]{1,16}$/.test(src.abgabeStand) ? src.abgabeStand : '';
  out.positionen = Array.isArray(src.positionen) ? src.positionen.slice(0, LIMITS.positionen).map(sanitizePosition) : [];
  // doppelte ids (z. B. von Hand kopierte Zeilen) würden Bearbeiten und Löschen in die falsche Zeile lenken
  const seen = new Set();
  for (const p of out.positionen) {
    while (seen.has(p.id)) p.id = newId();
    seen.add(p.id);
  }
  out.art = src.art === 'matten' ? 'matten' : 'staebe';
  out.matten = Array.isArray(src.matten) ? src.matten.slice(0, LIMITS.positionen).map(sanitizeMatte) : [];
  for (const m of out.matten) {
    while (seen.has(m.id)) m.id = newId();
    seen.add(m.id);
  }
  out.zubehoer = Array.isArray(src.zubehoer) ? src.zubehoer.slice(0, LIMITS.zubehoer).map(sanitizeZubehoer) : [];
  out.revisionen = Array.isArray(src.revisionen) ? src.revisionen.slice(-LIMITS.revisionen).map(sanitizeRevision) : [];
  return out;
}

// Revision: Kopf und eingefrorener Stand (Positionen und Zubehör wie in der Liste bereinigt, ids bleiben)
export function sanitizeRevision(r) {
  const src = r && typeof r === 'object' ? r : {};
  const basis = src.basis && typeof src.basis === 'object' ? src.basis : {};
  return {
    id: id(src.id),
    index: text(src.index, 8) || 'a',
    datum: text(src.datum, 20),
    text: text(src.text),
    gez: text(src.gez, 20),
    basis: {
      positionen: Array.isArray(basis.positionen) ? basis.positionen.slice(0, LIMITS.positionen).map(sanitizePosition) : [],
      matten: Array.isArray(basis.matten) ? basis.matten.slice(0, LIMITS.positionen).map(sanitizeMatte) : [],
      zubehoer: Array.isArray(basis.zubehoer) ? basis.zubehoer.slice(0, LIMITS.zubehoer).map(sanitizeZubehoer) : [],
    },
  };
}

// nächste Listen-Nr.: letzte Zahl um 1 erhöhen («B-001.1» → «B-001.2»), sonst «… .2»
export function nextListeNr(nr) {
  const s = String(nr || '').trim();
  if (!s) return '';
  const m = /^(.*?)(\d+)(\D*)$/.exec(s);
  if (!m) return `${s}.2`;
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return `${m[1]}${n}${m[3]}`;
}


// höchstens so viele Listen je Projekt (Zusammenführen prüft vorher, damit nichts still wegfällt)
export const MAX_LISTEN = 50;

export function sanitizeModel(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const p = src.projekt && typeof src.projekt === 'object' ? src.projekt : {};
  const listen = Array.isArray(p.listen) && p.listen.length ? p.listen.slice(0, MAX_LISTEN).map(sanitizeListe) : [createListe()];
  // doppelte Listen-ids (von Hand bearbeitete Datei) brächten Zusammenführen und Öffnen durcheinander
  const seen = new Set();
  for (const l of listen) {
    while (seen.has(l.id)) l.id = newId();
    seen.add(l.id);
  }
  return {
    format: FORMAT,
    v: VERSION,
    projekt: {
      id: id(p.id),
      objekt: text(p.objekt),
      adresse: text(p.adresse, 400),
      verfasser: text(p.verfasser, 400),
      unternehmer: text(p.unternehmer, 400),
      listen,
    },
  };
}

// ---------- Ersetzte Werte melden ----------
// Welche Zahlen hat sanitizeModel in einer Datei (Link, Import) ersetzt? Unsinnige Werte stehen nur in einer von Hand
// oder von einem anderen Programm veränderten Datei (Stk. «12a» → 1, Matte Stk. −5 → 1, Abstand 0 → 150 mm) – sie
// werden beim Öffnen gemeldet statt still übernommen. Fehlende Angaben zählen nicht (ältere Fassungen), Rundung auf
// ganze mm bzw. 0.1° auch nicht. model = das bereinigte Modell (gleiche Reihenfolge der Listen und Positionen).
// Ergebnis: Texte wie «Pos. 3: Stk. «12a» → 1» (mit «Liste B-2,» davor, wenn das Projekt mehrere Listen hat).
export function replacedValues(raw, model = sanitizeModel(raw)) {
  return replacedEntries(raw, model).map((x) => x.text);
}

// wie replacedValues, je Wert mit der Liste (Index im Projekt) und dem Vorsatz «Liste …, » – zwei Listen können
// dieselbe Listen-Nr. haben, zusammengefasst wird darum nach dem Index, nicht nach dem Text (Ä2-5)
function replacedEntries(raw, model) {
  const out = [];
  const listen = raw && raw.projekt && Array.isArray(raw.projekt.listen) ? raw.projekt.listen : [];
  const absent = (v) => v === undefined || v === null || v === '';
  // 1e400 in der Datei liest JSON.parse als Infinity – JSON.stringify gäbe «null» (Gesamtprüfung 26.12.2026, E-1)
  const show = (v) => (typeof v === 'string' ? v : typeof v === 'number' && !Number.isFinite(v) ? (v > 0 ? 'zu grosse Zahl' : 'zu grosse negative Zahl') : JSON.stringify(v) ?? String(v)).slice(0, 24).replace(/-/g, '−');
  const fmt = (v) => String(v).replace(/-/g, '−');
  // gleich, wenn die Datei eine Zahl hatte, die bis auf die Rundung (tol) dem bereinigten Wert entspricht
  const same = (v, now, tol) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) && Math.abs(n - now) <= tol;
  };
  listen.slice(0, MAX_LISTEN).forEach((rl, li) => {
    const l = model.projekt.listen[li];
    if (!rl || typeof rl !== 'object' || !l) return;
    const head = model.projekt.listen.length > 1 ? `Liste ${l.listeNr || li + 1}, ` : '';
    const add = (text) => out.push({ liste: li, head, text: head + text });
    const check = (where, label, v, now, tol, unit = '') => {
      if (!absent(v) && !same(v, now, tol)) add(`${where}: ${label} «${show(v)}»${unit} → ${fmt(now)}${unit}`);
    };
    const positionen = Array.isArray(rl.positionen) ? rl.positionen.slice(0, LIMITS.positionen) : [];
    positionen.forEach((rp, pi) => {
      const p = l.positionen[pi];
      if (!rp || typeof rp !== 'object' || !p) return;
      const at = `Pos. ${p.pos}`;
      check(at, 'Pos.-Nr.', rp.pos, p.pos, 0);
      check(at, 'Stk.', rp.stk, p.stk, 0);
      check(at, 'Ø', rp.ds, p.ds, 0, ' mm');
      if (!absent(rp.rolle) && sanitizeRoll(rp.rolle, null) === null) add(`${at}: Biegerolle «${show(rp.rolle)}» → ${p.rolle}`);
      const legs = rp.form && Array.isArray(rp.form.schenkel) ? rp.form.schenkel.slice(0, LIMITS.schenkel) : [];
      legs.forEach((rs, si) => {
        const s = p.form.schenkel[si];
        if (!rs || typeof rs !== 'object' || !s) return;
        check(at, `Schenkel ${si + 1} Länge`, rs.L, s.L, 0.5, ' mm');
        check(at, `Schenkel ${si + 1} Winkel`, rs.A, s.A, 0.05, '°');
        if (si < legs.length - 1 && !absent(rs.R) && sanitizeRoll(rs.R, null) === null) add(`${at}: Biegerolle nach Schenkel ${si + 1} «${show(rs.R)}» → wie die Position (${p.rolle})`);
      });
    });
    const matten = Array.isArray(rl.matten) ? rl.matten.slice(0, LIMITS.positionen) : [];
    matten.forEach((rm, mi) => {
      const m = l.matten[mi];
      if (!rm || typeof rm !== 'object' || !m) return;
      const at = `Matte Pos. ${m.pos}`;
      check(at, 'Pos.-Nr.', rm.pos, m.pos, 0);
      check(at, 'Stk.', rm.stk, m.stk, 0);
      // die gebogene Richtung ist die Summe der Schenkel (so gewollt), der Katalog gibt Format und Gewicht vor
      const bent = m.biegung ? (m.biegung.stab === 'quer' ? 'B' : 'L') : '';
      if (bent !== 'L') check(at, 'Länge', rm.L, m.L, 0.5, ' mm');
      if (bent !== 'B') check(at, 'Breite', rm.B, m.B, 0.5, ' mm');
      if (m.art === 'lager' && m.katalog === 'frei') {
        check(at, 'Format Länge', rm.formatL, m.formatL, 0.5, ' mm');
        check(at, 'Format Breite', rm.formatB, m.formatB, 0.5, ' mm');
        check(at, 'Gewicht der Matte', rm.kgFormat, m.kgFormat, 0.005, ' kg');
      }
      if (m.art === 'liste') {
        for (const [key, name] of [['laengs', 'längs'], ['quer', 'quer']]) {
          const rb = rm[key] && typeof rm[key] === 'object' ? rm[key] : {};
          check(at, `Stäbe ${name} Ø`, rb.ds, m[key].ds, 0, ' mm');
          check(at, `Stäbe ${name} Abstand`, rb.e, m[key].e, 0.5, ' mm');
        }
      }
      if (rm.biegung && typeof rm.biegung === 'object' && !m.biegung) add(`${at}: Biegung unlesbar → flache Matte`);
    });
    const zubehoer = Array.isArray(rl.zubehoer) ? rl.zubehoer.slice(0, LIMITS.zubehoer) : [];
    zubehoer.forEach((rz, zi) => {
      const z = l.zubehoer[zi];
      if (!rz || typeof rz !== 'object' || !z) return;
      check(`Zubehör Zeile ${zi + 1}`, 'Stk.', rz.stk, z.stk, 0);
      check(`Zubehör Zeile ${zi + 1}`, 'Höhe', rz.hoehe, z.hoehe, 0.5, ' mm');
    });
  });
  return out;
}

// Meldung beim Öffnen (Datei, Link, Import) – höchstens max Werte, dann «und n weitere»; '' ohne ersetzte Werte.
// wo: «in der Datei» bzw. «im Link» (Ä-8). Folgen mehrere Werte derselben Liste, steht «Liste …,» nur beim ersten –
// die Meldung wird so am Handy deutlich kürzer. Dieselbe Liste heisst derselbe Index: zwei Listen mit gleicher Nr.
// bekommen je ihren Vorsatz (Ä2-5).
export function replacedNote(raw, model, max = 8, wo = 'in der Datei') {
  const list = replacedEntries(raw, model || sanitizeModel(raw));
  if (!list.length) return '';
  const more = list.length > max ? `; und ${list.length - max} weitere` : '';
  const shown = list.slice(0, max).map((x, i) => (x.head && i > 0 && list[i - 1].liste === x.liste ? x.text.slice(x.head.length) : x.text));
  return `Unsinnige Werte ${wo} ersetzt (von Hand oder mit einem anderen Programm verändert?): ${shown.join('; ')}${more}. Bitte diese Positionen prüfen.`;
}

// Ist das eine Eisenlister-Datei? (nicht {} oder [] oder eine fremde JSON-Datei)
export function looksLikeModel(raw) {
  return Boolean(raw && typeof raw === 'object' && !Array.isArray(raw) && raw.format === FORMAT && raw.projekt && typeof raw.projekt === 'object');
}

// Positionen neu nummerieren (1, 2, 3 … in der aktuellen Reihenfolge)
export function renumber(liste) {
  liste.positionen.forEach((p, i) => { p.pos = i + 1; });
  return liste;
}

export const nextPos = (liste) => (liste.positionen.length ? Math.max(...liste.positionen.map((p) => p.pos || 0)) + 1 : 1);

