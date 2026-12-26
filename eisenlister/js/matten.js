// Bewehrungsmatten von Eisenlister Web (ohne DOM, in Node testbar).
//
// Die Richtlinie Betonstahlverarbeitung 2025 verlangt für Matten eine eigene Liste (Ziff. 4.2.3), gibt aber kein
// Schema vor. Eine Mattenliste ist eine Liste mit art 'matten'; ihre Positionen stehen in liste.matten:
//
//   Matte { id, pos, stk, art: 'lager' | 'liste', katalog, typ, L, B, formatL, formatB, kgFormat, laengs, quer, biegung, bemerkung }
//     Lagermatte  katalog = id aus MATTEN_KATALOG (oder 'frei': Typ, Format und kg/Matte selbst eingegeben);
//                 formatL × formatB = Format der ganzen Matte, L × B = Zuschnitt (gleich dem Format = ganze Matte);
//                 kgFormat = Gewicht der ganzen Matte, ein Zuschnitt zählt nach Fläche
//     Listenmatte auf Mass: L × B, Stäbe laengs { ds, e } (parallel zu L) und quer { ds, e } in mm; die App legt die
//                 Stäbe mittig mit gleichen Überständen (mindestens 25 mm) und rechnet Stabzahl, Querschnitt, Gewicht
//
//   biegung     null = flache Matte, sonst { stab: 'laengs' | 'quer', schenkel: [{ L, A }] } (BVBS-Block Gy / Gx):
//                 'laengs' = Längsstäbe gebogen (Knicke quer über die Matte), Summe der Schenkel = Länge L;
//                 'quer' = Querstäbe gebogen, Summe = Breite B. Schenkel als Aussenmasse wie bei Stäben, A = Winkel nach
//                 dem Schenkel in Grad (+ im Uhrzeigersinn), letzter A = 0. Gerechnet, zugeschnitten und verrechnet wird
//                 die flache Matte L × B (wie die Stablänge als Summe der Aussenmasse).
//
// Längen in mm. Katalog: technische Angaben aus öffentlichen Lagermatten-Listen (Debrunner Acifer, Stand 2021–2026),
// ohne Preise – vor der Bestellung beim Händler prüfen; Gewichte gelten für die ganze Matte.
import { kgPerM, legMinDetail, rollDiameter } from './rebar-core.js';
// Lage der Stäbe einer Lagermatte (Kreisbezug ist unbedenklich: beide Module rufen einander erst in Funktionen auf)
import { mattenLage } from './matten-svg.js';

export const MATTEN_QUELLE = 'Lagermatten nach Händlerlisten (Debrunner Acifer, Stand 2021–2026; bewehrungstechnik.ch) – Gewichte vor der Bestellung prüfen';
export const UE_MIN = 25; // kleinster Überstand der Stäbe (mm), Listenmatten-Programm Debrunner Acifer
export const LISTE_MAX = { L: 12000, B: 3000 }; // übliches Höchstformat für Listenmatten

// Lagermatten: Familie, Typ, Format, Stäbe längs/quer (Ø, Abstand als Text, auch «6.0/4.5»), Querschnitt mm²/m, kg/Matte
const K = (typ, ds, e, as, kg) => ({ id: typ.replace(/\s+/g, ''), typ, familie: 'K-Matten', sorte: 'B500A', formatL: 5000, formatB: 2000, laengs: `Ø ${ds} / ${e}`, quer: `Ø ${ds} / ${e}`, asL: as, asQ: as, kg, e: Number(e) });
const Z = (typ, L, dsL, dsQ, asL, asQ, kg) => ({ id: typ.replace(/\s+/g, ''), typ, familie: 'Z-Matten (Static)', sorte: 'B500A', formatL: L, formatB: 2000, laengs: `Ø ${dsL} / 100/150`, quer: `Ø ${dsQ} / 150`, asL, asQ, kg, e: 150 });
const HX = (typ, L, ds, as, kg) => ({ id: typ.replace(/\s+/g, ''), typ, familie: 'HX-Matten (topar-M / wama 500)', sorte: 'B500B', formatL: L, formatB: 2100, laengs: `Ø ${ds} / 150`, quer: `Ø ${ds} / 150`, asL: as, asQ: as, kg, e: 150 });
export const MATTEN_KATALOG = [
  K('K 196', 5, 100, 196, 30.8), K('K 283', 6, 100, 283, 44.4), K('K 188', 6, 150, 188, 30.2), K('K 335', 8, 150, 335, 53.7),
  Z('Z 248.5', 5000, '6.0/4.5', 7, 248, 257, 34.3), Z('Z 248.6', 6000, '6.0/4.5', 7, 248, 257, 41.7),
  Z('Z 348.5', 5000, '7.0/5.5', 8, 348, 335, 46.3), Z('Z 348.6', 6000, '7.0/5.5', 8, 348, 335, 56.4),
  Z('Z 442.5', 5000, '8.0/6.0', 9, 442, 424, 58.6), Z('Z 442.6', 6000, '8.0/6.0', 9, 442, 424, 71.3),
  Z('Z 558.5', 5000, '8.5/7.5', 10, 558, 524, 73.2), Z('Z 558.6', 6000, '8.5/7.5', 10, 558, 524, 89.1),
  HX('HX 257.51', 5100, 7, 257, 43.1), HX('HX 257.63', 6300, 7, 257, 53.3),
  HX('HX 335.51', 5100, 8, 335, 56.4), HX('HX 335.63', 6300, 8, 335, 69.7),
  HX('HX 424.51', 5100, 9, 424, 71.3), HX('HX 424.63', 6300, 9, 424, 88.0),
  HX('HX 523.51', 5100, 10, 523, 88.1), HX('HX 523.63', 6300, 10, 523, 108.8),
];
export const katalogById = (id) => MATTEN_KATALOG.find((k) => k.id === id) || null;
export const MATTEN_DS = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10, 12, 14, 16];

const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def);
// Zahl aus einer Datei: fehlt oder unter der Grenze = Standardwert, zu gross = Obergrenze (nicht still der Standardwert)
const clamp = (v, lo, hi, def) => {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo ? Math.min(hi, n) : def;
};
// kaufmännisch auf 2 Stellen, ohne Fehler der Binärdarstellung (wie fixed() und der Zusammenzug der Stabliste)
const r2 = (v) => (Math.sign(v) * Math.round(Math.abs(v) * 100 * (1 + 1e-12))) / 100;

// Lagermatte ganz (auch quer eingetragen: L × B = Format B × L) – sonst ein Zuschnitt
export const istGanz = (m) => Boolean(m) && ((m.L === m.formatL && m.B === m.formatB) || (m.L === m.formatB && m.B === m.formatL));
// Mass in m: 2 Stellen, mit Millimetern 3 Stellen (Eingabe auf 0.1 cm genau)
export const mMass = (mm) => { const v = Math.round(num(mm)); return (v / 1000).toFixed(v % 10 ? 3 : 2); };
const text = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, max);

// neue Matte: Lagermatte K 188 (die häufigste kleine Matte) bzw. die übergebenen Werte
export function createMatte(over = {}) {
  const k = katalogById('K188');
  return {
    id: null, pos: null, stk: 2, art: 'lager', katalog: k.id, typ: k.typ,
    L: k.formatL, B: k.formatB, formatL: k.formatL, formatB: k.formatB, kgFormat: k.kg,
    laengs: { ds: 8, e: 150 }, quer: { ds: 8, e: 150 }, biegung: null, bemerkung: '',
    ...over,
  };
}

// Lagermatte auf einen Katalogtyp setzen (ganze Matte; ein Zuschnitt wird auf das neue Format begrenzt)
export function withKatalog(m, id) {
  const k = katalogById(id);
  if (!k) return { ...m, art: 'lager', katalog: 'frei' };
  const cut = m.art === 'lager' && m.katalog && m.katalog !== 'frei' && !istGanz(m);
  return mitBiegung({
    ...m, art: 'lager', katalog: k.id, typ: k.typ, formatL: k.formatL, formatB: k.formatB, kgFormat: k.kg,
    L: cut ? Math.min(m.L, k.formatL) : k.formatL, B: cut ? Math.min(m.B, k.formatB) : k.formatB,
  });
}

// ---------- gebogene Matten ----------
export const BIEGE_MAX = 12; // Schenkel
export const BIEGE_STAB = { laengs: 'Längsstäbe', quer: 'Querstäbe' };

// Biegung bereinigen: 2 bis BIEGE_MAX Schenkel; Knicke mit 0° (kein Knick) legen die Schenkel zusammen; ein Schenkel
// der Länge 0 gibt seinen Knick an den vorherigen weiter (90° + 90° = 180°); Winkel über ±180° auf ±180°; sonst null
export function sanitizeBiegung(b) {
  if (!b || typeof b !== 'object' || (b.stab !== 'laengs' && b.stab !== 'quer') || !Array.isArray(b.schenkel)) return null;
  const legs = [];
  const angle = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(-180, Math.min(180, n)) * 10) / 10 : 0; };
  for (const x of b.schenkel.slice(0, BIEGE_MAX * 2)) {
    const L = Math.round(clamp(x && x.L, 1, 20000, 0));
    const A = angle(x && x.A);
    const prev = legs[legs.length - 1];
    if (!(L > 0)) { if (prev) prev.A = angle(prev.A + A); continue; }
    if (prev && prev.A === 0) { prev.L += L; prev.A = A; } else legs.push({ L, A });
  }
  if (legs.length > BIEGE_MAX) legs.length = BIEGE_MAX;
  if (legs.length < 2) return null;
  legs[legs.length - 1].A = 0;
  return { stab: b.stab, schenkel: legs };
}
export const biegeSumme = (b) => (b && Array.isArray(b.schenkel) ? b.schenkel.reduce((s, x) => s + (Number(x.L) || 0), 0) : 0);

// Länge (Längsstäbe gebogen) bzw. Breite (Querstäbe gebogen) = Summe der Schenkel
export function mitBiegung(m) {
  if (!m || !m.biegung) return m;
  const sum = Math.min(20000, Math.round(biegeSumme(m.biegung)));
  if (!(sum > 0)) return m;
  return m.biegung.stab === 'quer' ? { ...m, B: sum } : { ...m, L: sum };
}

// Schnellformen über die Gesamtlänge D (mm): Winkel, U, Z, Hut (wie das gebogene Beispiel der BVBS-Richtlinie)
export const BIEGE_FORMEN = [
  { id: 'winkel', name: 'Winkel', title: 'ein Knick (90°)' },
  { id: 'u', name: 'U', title: 'zwei Knicke gleichsinnig (Bügelmatte, Randabschluss)' },
  { id: 'z', name: 'Z', title: 'zwei Knicke gegensinnig (Kröpfung, Absatz)' },
  { id: 'hut', name: 'Hut', title: 'vier Knicke: Flansch, Steg, Rücken, Steg, Flansch' },
];
export function biegeForm(id, D) {
  const r10 = (v) => Math.max(10, Math.round(v / 10) * 10);
  const a = r10(Math.min(500, D / 4));
  if (id === 'u') return [{ L: a, A: 90 }, { L: D - 2 * a, A: 90 }, { L: a, A: 0 }];
  if (id === 'z') return [{ L: a, A: 90 }, { L: D - 2 * a, A: -90 }, { L: a, A: 0 }];
  if (id === 'hut') {
    const f = r10(Math.min(200, D / 10)), h = r10(Math.min(600, D / 5));
    return [{ L: f, A: -90 }, { L: h, A: 90 }, { L: D - 2 * f - 2 * h, A: 90 }, { L: h, A: -90 }, { L: f, A: 0 }];
  }
  return [{ L: D - a, A: 90 }, { L: a, A: 0 }];
}

// Ø der gebogenen Stäbe: Listenmatte aus den Stäben, Lagermatte aus dem Katalog («Ø 8 / 150»), sonst null
export function biegeDs(m) {
  if (!m || !m.biegung) return null;
  const dir = m.biegung.stab === 'quer' ? 'quer' : 'laengs';
  if (m.art === 'liste') return m[dir] && m[dir].ds > 0 ? m[dir].ds : null;
  const k = katalogById(m.katalog);
  // Stück liegt quer in der Matte (passt nur so, wie mattenLage es zeichnet): Längs- und Querstäbe der Matte vertauscht
  const gedreht = !(m.L <= m.formatL && m.B <= m.formatB) && m.L <= m.formatB && m.B <= m.formatL;
  const kdir = gedreht ? (dir === 'quer' ? 'laengs' : 'quer') : dir;
  const hit = k && /Ø\s*([\d.]+)/.exec(k[kdir]);
  return hit ? Number(hit[1]) : null;
}

// «Längsstäbe gebogen: 50 / 400 / 50 cm» und, wo nicht 90°, die Winkel
export function biegeText(b, { kurz = false } = {}) {
  if (!b) return '';
  const masse = b.schenkel.map((x) => cmT(x.L)).join(kurz ? '/' : ' / ');
  const raw = b.schenkel.slice(0, -1).map((x) => Number(x.A) || 0);
  const winkel = raw.map((a) => Math.abs(a));
  // gegenläufige Knicke (Z, Hut): mit Vorzeichen – sonst läsen sich U und Z gleich
  const gegen = raw.some((a) => a > 0) && raw.some((a) => a < 0);
  const schraeg = gegen ? ` · ${raw.map((a) => `${a < 0 ? '−' : '+'}${Math.abs(a)}°`).join(', ')}`
    : winkel.some((w) => w !== 90) ? ` · ${winkel.map((w) => `${w}°`).join(', ')}` : '';
  return kurz ? `gebogen ${masse}${schraeg}` : `${BIEGE_STAB[b.stab]} gebogen: ${masse} cm${schraeg}`;
}

// Lage der Knicke über die gebogene Richtung (mm, an den Aussenecken = Summe der Schenkel bis dort)
export function biegeStellen(b) {
  const out = [];
  let s = 0;
  if (!b) return out;
  b.schenkel.slice(0, -1).forEach((x) => { s += x.L; out.push(s); });
  return out;
}

export function sanitizeMatte(raw, index = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const art = src.art === 'liste' ? 'liste' : 'lager';
  const len = (v, def) => Math.round(clamp(v, 1, 20000, def));
  const bars = (b) => ({ ds: clamp(b && b.ds, 3, 20, 8), e: Math.round(clamp(b && b.e, 20, 1000, 150)) });
  const k = art === 'lager' ? katalogById(src.katalog) : null;
  // ohne Länge/Breite in der Datei: Lagermatte = ganze Matte im Format (Katalog bzw. eigenes Format), nicht still ein
  // Zuschnitt 5.00 × 2.00 m mit falschem Gewicht (Gesamtprüfung 26.12.2026: HX 257.51 ohne L/B → 40.24 statt 43.1 kg)
  const defL = k ? k.formatL : art === 'lager' ? len(src.formatL, 5000) : 5000;
  const defB = k ? k.formatB : art === 'lager' ? len(src.formatB, 2000) : 2000;
  const out = {
    // kein Name aus Object.prototype («constructor» …) als id, wie im Modell (Gesamtprüfung 26.12.2026, Sicherheit G-2)
    id: typeof src.id === 'string' && /^[\w-]{1,40}$/.test(src.id) && !(src.id in Object.prototype) ? src.id : Math.random().toString(36).slice(2, 10),
    pos: Math.round(clamp(src.pos, 1, 99999, index + 1)),
    stk: Math.round(clamp(src.stk, 0, 99999, 1)),
    art,
    katalog: art === 'lager' ? (k ? k.id : 'frei') : null,
    typ: text(src.typ, 40),
    L: len(src.L, defL),
    B: len(src.B, defB),
    formatL: len(src.formatL, len(src.L, 5000)),
    formatB: len(src.formatB, len(src.B, 2000)),
    kgFormat: Math.round(clamp(src.kgFormat, 0, 5000, 0) * 100) / 100,
    laengs: bars(src.laengs),
    quer: bars(src.quer),
    biegung: sanitizeBiegung(src.biegung),
    bemerkung: text(src.bemerkung),
  };
  if (k) { out.typ = k.typ; out.formatL = k.formatL; out.formatB = k.formatB; out.kgFormat = k.kg; } // Katalog gilt
  return mitBiegung(out);
}

// Stäbe einer Listenmatte über die Breite b (mm) mit Abstand e: Anzahl und Überstand je Seite
export function barLayout(b, e) {
  if (!(b > 0) || !(e > 0)) return { n: 0, ue: 0 };
  const n = Math.max(1, Math.floor((b - 2 * UE_MIN) / e + 1e-9) + 1);
  return { n, ue: (b - (n - 1) * e) / 2 };
}
// Querschnitt mm²/m aus Ø und Abstand
export const asPerM = (ds, e) => (ds > 0 && e > 0 ? Math.round((Math.PI / 4) * ds * ds * 1000 / e) : 0);

// Kennzahlen einer Matte: Fläche (m²) und Gewicht je Stück und total, Querschnitte, Stabzahlen
export function matteFigures(m) {
  const L = num(m && m.L), B = num(m && m.B), stk = Math.max(0, Math.round(num(m && m.stk)));
  const m2 = (L * B) / 1e6;
  if (m && m.art === 'liste') {
    const l = barLayout(B, m.laengs.e); // Längsstäbe liegen über die Breite verteilt
    const q = barLayout(L, m.quer.e);
    const kgStk = (l.n * L / 1000) * kgPerM(m.laengs.ds) + (q.n * B / 1000) * kgPerM(m.quer.ds);
    return { m2, m2Total: m2 * stk, kgStk, kgTotal: kgStk * stk, kgM2: m2 > 0 ? kgStk / m2 : 0, nL: l.n, nQ: q.n, ueL: q.ue, ueQ: l.ue, asL: asPerM(m.laengs.ds, m.laengs.e), asQ: asPerM(m.quer.ds, m.quer.e), cut: false };
  }
  const fm2 = (num(m && m.formatL) * num(m && m.formatB)) / 1e6;
  const kgStk = fm2 > 0 ? num(m && m.kgFormat) * (m2 / fm2) : 0;
  const k = katalogById(m && m.katalog);
  const cut = Boolean(m) && !istGanz(m);
  return { m2, m2Total: m2 * stk, kgStk, kgTotal: kgStk * stk, kgM2: m2 > 0 ? kgStk / m2 : 0, asL: k ? k.asL : null, asQ: k ? k.asQ : null, cut };
}

const cmT = (mm) => { const v = Math.round(num(mm)) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const mT = mMass;

// kurzer Text: «K 188 · 5.00 × 2.00 m», Zuschnitt «K 188 · Zuschnitt 2.40 × 2.00 m», Listenmatte «Ø 8/150 · Ø 8/150»
export function matteText(m) {
  if (!m) return '';
  const bent = m.biegung ? ' · gebogen' : '';
  if (m.art === 'liste') return `Listenmatte Ø ${m.laengs.ds}/${m.laengs.e} · Ø ${m.quer.ds}/${m.quer.e}${bent}`;
  const cut = !istGanz(m);
  return `${m.typ || 'Lagermatte'}${cut ? ` · Zuschnitt ${mT(m.L)} × ${mT(m.B)} m` : ` · ${mT(m.L)} × ${mT(m.B)} m`}${bent}`;
}

// Prüfungen: { level: 'error' | 'warn' | 'hint', text }; sorte = Stahlsorte der Liste (Lagermatte anderer Sorte: Warnung)
export function checkMatte(m, { sorte = null } = {}) {
  const out = [];
  const push = (level, t) => out.push({ level, text: t });
  if (!(num(m.stk) > 0)) push('error', 'Stückzahl fehlt oder ist 0 – mindestens 1 Stk. eingeben.');
  if (!(num(m.L) > 0) || !(num(m.B) > 0)) { push('error', !(num(m.L) > 0) && !(num(m.B) > 0) ? 'Länge und Breite fehlen – beide in cm eingeben.' : `${num(m.L) > 0 ? 'Breite' : 'Länge'} fehlt – in cm eingeben.`); return out; }
  if (m.art === 'liste') {
    for (const [label, b] of [['längs', m.laengs], ['quer', m.quer]]) {
      if (!(b.ds >= 4 && b.ds <= 16)) push('error', `Stäbe ${label}: Ø ${b.ds} mm – möglich sind 4 bis 16 mm.`);
      if (!(b.e >= 50 && b.e <= 500)) push('error', `Stäbe ${label}: Abstand ${b.e} mm – möglich sind 50 bis 500 mm.`);
    }
    if (Math.max(m.L, m.B) > LISTE_MAX.L || Math.min(m.L, m.B) > LISTE_MAX.B) push('warn', `Grösser als ${mT(LISTE_MAX.L)} × ${mT(LISTE_MAX.B)} m: Listenmatten nur nach Rücksprache mit dem Mattenlieferanten.`);
    const f = matteFigures(m);
    if (f.nL < 2 || f.nQ < 2) push('error', 'Zu klein für den Stababstand: je Richtung braucht es mindestens 2 Stäbe.');
    if (m.B > m.L) push('hint', 'Breite grösser als Länge: Längsstäbe laufen parallel zur Länge – sind die Masse vertauscht?');
  } else {
    if (!(num(m.kgFormat) > 0)) push('error', 'Gewicht der Matte fehlt (kg pro ganze Matte).');
    const k = katalogById(m.katalog);
    if (k && sorte && k.sorte !== sorte) push('warn', `${k.typ} ist ${k.sorte}, die Liste ${sorte}: verschiedene Duktilitätsklassen auf getrennte Listen (RL 4.2.2) – Stahlsorte der Liste anpassen.`);
    const fits = (m.L <= m.formatL && m.B <= m.formatB) || (m.L <= m.formatB && m.B <= m.formatL);
    if (!fits) push('error', `Zuschnitt grösser als die Matte (${mT(m.formatL)} × ${mT(m.formatB)} m).`);
    else if (!istGanz(m)) push('hint', 'Zuschnitt: Gewicht nach Fläche – verrechnet wird je nach Händler die ganze Matte.');
  }
  if (m.biegung) checkBiegung(m, push);
  return out;
}

// Prüfungen der Biegung: Mindestschenkel wie bei Stäben (RL 2025, Biegerolle d3 des gebogenen Stabs) und bei
// Listenmatten Querstäbe im Biegebereich (dort sitzt ein Schweisspunkt)
function checkBiegung(m, push) {
  const b = m.biegung;
  const legs = b.schenkel;
  const ds = biegeDs(m);
  const stab = BIEGE_STAB[b.stab];
  const D = b.stab === 'quer' ? m.B : m.L;
  if (Math.abs(biegeSumme(b) - D) > 0.5) push('error', biegeSumme(b) > 20000
    ? `Summe der Schenkel ${cmT(biegeSumme(b))} cm: höchstens 2000 cm – Schenkel kürzen.`
    : `Summe der Schenkel ${cmT(biegeSumme(b))} cm passt nicht zur ${b.stab === 'quer' ? 'Breite' : 'Länge'} ${cmT(D)} cm – Schenkel anpassen.`);
  if (!ds) { push('hint', `Ø der gebogenen ${stab} unbekannt: Mindestschenkel nicht geprüft.`); return; }
  const short = [];
  legs.forEach((x, i) => {
    const d = legMinDetail(legs, i, ds, 'd3');
    if (d && x.L < d.need - 0.5) short.push(`Schenkel ${i + 1}: ${cmT(x.L)} cm (mind. ${cmT(Math.ceil(d.need / 10) * 10)} cm)`);
  });
  if (short.length) push('warn', `Zu kurz für Ø ${ds} mm mit Biegerolle d3 = ${cmT(rollDiameter(ds, 'd3'))} cm (RL 3.2, Tabelle 1): ${short.join(', ')} – Schenkel verlängern.`);
  const sharp = legs.slice(0, -1).map((x, i) => ({ i, a: Math.abs(x.A) })).filter((k) => k.a > 135);
  if (sharp.length) push('hint', `${sharp.map((k) => `Knick ${k.i + 1}: ${k.a}°`).join(', ')} – über 135°, mit dem Mattenlieferanten klären.`);
  if (m.art === 'liste') {
    // Stäbe der anderen Richtung (die Schweisspunkte) über die gebogene Richtung
    const other = b.stab === 'quer' ? m.laengs : m.quer;
    const lay = barLayout(b.stab === 'quer' ? m.B : m.L, other.e);
    const zone = rollDiameter(ds, 'd3') / 2 + ds + other.ds; // Bogen mit Aussenradius und halbem Querstab
    const hits = biegeStellen(b).map((s, i) => ({ s, i })).filter(({ s }) => {
      for (let j = 0; j < lay.n; j++) if (Math.abs(lay.ue + j * other.e - s) < zone) return true;
      return false;
    });
    if (hits.length) push('hint', `${hits.map((h) => `Knick ${h.i + 1} (bei ${cmT(h.s)} cm)`).join(', ')}: ${b.stab === 'quer' ? 'Längsstab' : 'Querstab'} im Biegebereich – dort ist ein Schweisspunkt. Knick zwischen zwei Stäbe legen (Teilung ${other.e} mm) oder mit dem Mattenlieferanten klären.`);
  } else {
    // Lagermatte: Stäbe nach Katalog (eigener Typ ohne Katalog: Lage unbekannt, keine Prüfung)
    const lay = mattenLage(m);
    if (lay.schematisch) return;
    const bars = b.stab === 'quer' ? lay.py : lay.px;
    // Z-Matten: Teilung der Querstäbe ist angenommen (siehe Skizze)
    const angenommen = lay.zmatte && ((b.stab === 'laengs') !== lay.gedreht);
    const r = rollDiameter(ds, 'd3') / 2 + ds;
    const hits = biegeStellen(b).map((s, i) => ({ s, i })).filter(({ s }) => bars.some((x) => Math.abs(x.p - s) < r + x.ds));
    // Zuschnitt: Die Lage der Stäbe zum Knick hängt davon ab, wo das Stück aus der Matte geschnitten wird – geprüft ist nur
    // ein Stück an der Mattenecke (Gesamtprüfung 26.12.2026: die Schneideskizze legt gleiche Stücke anders, dort lag ein
    // Querstab 5 mm neben dem Knick ohne Hinweis; umgekehrt kam der Hinweis, obwohl die Lage im Plan frei war)
    const zuschnitt = !istGanz(m);
    const name = b.stab === 'quer' ? 'Längsstab' : 'Querstab';
    if (hits.length) push('hint', `${hits.map((h) => `Knick ${h.i + 1} (bei ${cmT(h.s)} cm)`).join(', ')}: ${name} im Biegebereich – dort ist ein Schweisspunkt${angenommen ? ' (Lage der Querstäbe angenommen)' : ''}${zuschnitt ? ', wenn das Stück an der Mattenecke geschnitten wird' : ''}. Knick zwischen zwei Stäbe legen oder mit dem Mattenlieferanten klären.`);
    else if (zuschnitt) push('hint', `Zuschnitt: Ob ein ${name} im Biegebereich liegt (Schweisspunkt), hängt davon ab, wo das Stück aus der Matte geschnitten wird – beim Schneiden die Knicke zwischen zwei Stäbe legen oder mit dem Mattenlieferanten klären.`);
  }
}

// Zusammenzug einer Mattenliste: je Lagermatten-Typ Stück, Fläche, Gewicht; Listenmatten zusammen; Totale
// Gleich lautende Mattentypen unterscheidbar machen (Zusammenzug, Schneideskizze): zuerst das Format dazuschreiben, dann
// «eigener Typ» neben einem Katalogtyp gleichen Namens, zuletzt das Gewicht der Matte – sonst sähe man beim Bestellen
// zweimal dieselbe Zeile (Gesamtprüfung 26.12.2026: zwei eigene «Q 1» 5.00 × 2.00 m mit 30 und 31 kg).
// rows: [{ typ, format, eigen, kgFormat }], typ wird angepasst. Die Doppelten je Stufe zuerst sammeln – in der Schleife
// umbenannt, fände die zweite Zeile keinen Namensgleichen mehr.
export function unterscheideTypen(rows) {
  const stufe = (zusatz) => {
    const doppelt = new Set(rows.filter((r) => rows.some((o) => o !== r && o.typ === r.typ)).map((r) => r.typ));
    for (const r of rows) if (doppelt.has(r.typ)) r.typ = zusatz(r);
  };
  stufe((r) => `${r.typ} (${r.format})`);
  // «eigener Typ» nur dort, wo ein Katalogtyp gleich heisst (zwei eigene Typen unterscheidet erst das Gewicht)
  const mitKatalog = new Set(rows.filter((r) => !r.eigen).map((r) => r.typ));
  stufe((r) => (r.eigen && mitKatalog.has(r.typ) ? r.typ.replace(/\)$/, ', eigener Typ)') : r.typ));
  stufe((r) => r.typ.replace(/\)$/, `, ${(Math.round((Number(r.kgFormat) || 0) * 100) / 100).toFixed(2)} kg/Matte)`));
  return rows;
}

export function summarizeMatten(liste) {
  const list = (liste && Array.isArray(liste.matten)) ? liste.matten : [];
  const byTyp = new Map();
  let lagerKg = 0, listeKg = 0, listeM2 = 0, listeStk = 0;
  // je Position gerundet wie in der Liste; Zeilen und Totale sind Summen dieser Werte (kein Rappen-Unterschied)
  for (const m of list) {
    const f = matteFigures(m);
    const kg = r2(f.kgTotal);
    const m2 = r2(f.m2Total);
    if (m.art === 'liste') { listeKg = r2(listeKg + kg); listeM2 = r2(listeM2 + m2); listeStk += m.stk; continue; }
    // wie die Schneideskizze: Katalogtyp, sonst Name + Format + kg (zwei eigene Typen gleichen Namens bleiben getrennt)
    const key = m.katalog && m.katalog !== 'frei' ? m.katalog : `frei|${m.typ}|${m.formatL}|${m.formatB}|${m.kgFormat}`;
    const row = byTyp.get(key) || { typ: m.typ || 'Lagermatte', format: `${mMass(m.formatL)} × ${mMass(m.formatB)} m`, eigen: key.startsWith('frei|'), kgFormat: m.kgFormat, stk: 0, m2: 0, kg: 0, ganz: 0, zuschnitt: 0 };
    row.stk += m.stk; row.m2 = r2(row.m2 + m2); row.kg = r2(row.kg + kg);
    if (f.cut) row.zuschnitt += m.stk; else row.ganz += m.stk;
    byTyp.set(key, row);
    lagerKg = r2(lagerKg + kg);
  }
  const rows = unterscheideTypen([...byTyp.values()]);
  for (const r of rows) { delete r.eigen; delete r.kgFormat; }
  const lager = rows.sort((a, b) => a.typ.localeCompare(b.typ, 'de', { numeric: true }));
  return { lager, liste: { stk: listeStk, m2: listeM2, kg: listeKg }, lagerKg, listeKg, totalKg: r2(lagerKg + listeKg), anzahl: list.length };
}

export const nextMattePos = (liste) => (liste.matten && liste.matten.length ? Math.max(...liste.matten.map((m) => m.pos || 0)) + 1 : 1);

// Die Zeichnung (Skizze, Miniskizze, Stablage) steht in matten-svg.js.
