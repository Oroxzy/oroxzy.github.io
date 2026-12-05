// Liefertermin erkennen (ohne DOM). Der Liefertermin bleibt Freitext («12.12.», «KW 50», «nach Abruf», «ab 14.12.
// vormittags»); für Übersicht, Filter «Termin bald» und Ordnung nimmt die App das erste Datum im Text.
//
// parseTermin(text, now, ref) → null oder { von, bis, kind, kw?, kw2?, jahr }   von/bis = Mitternacht (Ortszeit) des ersten und
//   letzten Tags: beim Datum derselbe Tag, bei «KW 50» Montag bis Freitag der ISO-Woche

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const midnight = (y, m, d) => new Date(y, m - 1, d).getTime();
const startOfDay = (t) => {
  const d = new Date(t);
  return midnight(d.getFullYear(), d.getMonth() + 1, d.getDate());
};

// Tage zwischen zwei Mitternachten (Sommerzeit: 23 oder 25 Stunden zählen als ein Tag)
const daysBetween = (a, b) => Math.round((b - a) / DAY);

function validDate(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2099)) return null;
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? t.getTime() : null;
}

// Montag der ISO-Woche w im Jahr y (Woche 1 enthält den 4. Januar); null, wenn es die Woche nicht gibt
function isoWeekMonday(y, w) {
  if (!(w >= 1 && w <= 53)) return null;
  const jan4 = new Date(y, 0, 4);
  const monday1 = midnight(y, 1, 4 - ((jan4.getDay() + 6) % 7));
  const d = new Date(monday1);
  d.setDate(d.getDate() + 7 * (w - 1));
  // Woche 53 gibt es nur, wenn ihr Donnerstag noch im Jahr y liegt
  const thursday = new Date(d);
  thursday.setDate(thursday.getDate() + 3);
  return thursday.getFullYear() === y ? d.getTime() : null;
}

// Jahr zu einem Datum ohne Jahr. Mit Bezug (Listendatum): das Jahr, in dem das Datum zwischen 2 Monaten vor und
// 10 Monaten nach dem Bezug liegt – so bleibt die Deutung, wie sie beim Eintragen war («15.6.» bleibt überfällig,
// auch im Dezember). Ohne Bezug: das Jahr, das am nächsten bei heute liegt («20.12.» im Januar = vergangener Dezember).
const BEFORE = 61 * DAY;
const AFTER = 304 * DAY;
function pickYear(base, make, fixed) {
  const y = new Date(base).getFullYear();
  let best = null;
  for (const year of [y - 1, y, y + 1]) {
    const t = make(year);
    if (t === null) continue;
    if (fixed && t >= base - BEFORE && t < base + AFTER) return { t, year };
    if (best === null || Math.abs(t - base) < Math.abs(best.t - base)) best = { t, year };
  }
  return best;
}

const fullYear = (s) => (s.length === 2 ? 2000 + Number(s) : Number(s));

// Jahr hinter «TT.MM.»: zwei- oder vierstellig direkt nach dem Punkt («12.12.26», «12.12.2026»), mit Leerschlag nur
// vierstellig («12.12. 2026»). Keine Uhrzeit («12.12. 14 Uhr», «12.12.08:00», «14.12. 16h»); ein Satzpunkt darf folgen.
const YEAR = String.raw`(?:(\d{4}|\d{2})|\s(\d{4}))(?!\d|\.\d|:|\s?(?:Uhr|h)\b)`;
const DM = String.raw`(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.`;
// Reihenfolge der Muster: ISO | «14.–18.12.» | «12.12.[Jahr][–18.12.[Jahr]]» | «KW 50[/2026 | /51 | -51]»
const PATTERN = new RegExp([
  String.raw`(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)`,
  String.raw`(?<![\d.])(\d{1,2})\.?\s?[–-]\s?(\d{1,2})\.\s?(\d{1,2})\.(?:${YEAR})?`,
  String.raw`${DM}(?:${YEAR})?(?:\s?[–-]\s?(\d{1,2})\.\s?(\d{1,2})\.(?:${YEAR})?)?`,
  String.raw`\bKW\s?(\d{1,2})(?:\s?([/.–-])\s?(\d{4}|\d{2})(?!\d))?(?!\d)`,
].join('|'), 'gi');

// Bezug für Termine ohne Jahr aus dem Listendatum («05.12.2026», «5.12.26», «2026-12-05»); null, wenn keines
export function terminBezug(datum) {
  const s = String(datum || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})$/.exec(s);
  return m ? validDate(fullYear(m[3]), Number(m[2]), Number(m[1])) : null;
}

// ref: Bezug für Daten ohne Jahr (terminBezug des Listendatums); ohne ref zählt heute
export function parseTermin(text, now = Date.now(), ref = null) {
  const s = String(text || '').slice(0, 200);
  if (!s.trim()) return null;
  const fixed = typeof ref === 'number' && Number.isFinite(ref);
  const base = fixed ? ref : startOfDay(now);
  const dayOf = (d, mo, y2, y4) => {
    const y = y2 || y4;
    if (y) { const t = validDate(fullYear(y), mo, d); return t === null ? null : { t, year: fullYear(y) }; }
    return pickYear(base, (yy) => validDate(yy, mo, d), fixed);
  };
  const range = (a, b) => ({ von: a.t, bis: b && b.t >= a.t && b.t - a.t <= 62 * DAY ? b.t : a.t, kind: 'datum', jahr: a.year });
  for (const m of s.matchAll(PATTERN)) {
    if (m[1]) {
      const t = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
      if (t !== null) return { von: t, bis: t, kind: 'datum', jahr: Number(m[1]) };
    } else if (m[4]) {
      // «14.–18.12.»: Bereich im selben Monat
      const b = dayOf(Number(m[5]), Number(m[6]), m[7], m[8]);
      const a = b && validDate(b.year, Number(m[6]), Number(m[4]));
      if (b && a !== null) return range({ t: a, year: b.year }, b);
    } else if (m[9]) {
      const a = dayOf(Number(m[9]), Number(m[10]), m[11], m[12]);
      if (!a) continue;
      // «14.12.–18.12.»: zweites Datum ohne Jahr im Jahr des ersten (bzw. im nächsten, wenn es sonst davor läge)
      let b = null;
      if (m[13]) {
        const d2 = Number(m[13]);
        const mo2 = Number(m[14]);
        if (m[15] || m[16]) b = dayOf(d2, mo2, m[15], m[16]);
        else {
          const t2 = validDate(a.year, mo2, d2);
          const t3 = t2 !== null && t2 < a.t ? validDate(a.year + 1, mo2, d2) : t2;
          if (t3 !== null) b = { t: t3, year: new Date(t3).getFullYear() };
        }
      }
      return range(a, b);
    } else if (m[17]) {
      const w = Number(m[17]);
      const sep = m[18];
      const n = m[19];
      let year = null;
      let w2 = 0;
      if (n && n.length === 4) year = Number(n);
      else if (n) {
        // zweistellig: eine zweite Woche («KW 50/51», «KW 50-51») oder ein Jahr («KW 50/26», nur nahe beim Bezug)
        const k = Number(n);
        const near = Math.abs(2000 + k - new Date(base).getFullYear()) <= 1;
        if (k > w && k - w <= 4 && k <= 53) w2 = k;
        else if (sep === '/' && near) year = 2000 + k;
      }
      const best = year !== null
        ? ((y) => { const t = isoWeekMonday(y, w); return t === null ? null : { t, year: y }; })(year)
        : pickYear(base, (y) => isoWeekMonday(y, w), fixed);
      if (!best) continue;
      const endMonday = w2 ? isoWeekMonday(best.year, w2) : best.t;
      const fri = new Date(endMonday === null ? best.t : endMonday);
      fri.setDate(fri.getDate() + 4);
      return { von: best.t, bis: fri.getTime(), kind: 'kw', kw: w, ...(w2 && endMonday !== null ? { kw2: w2 } : {}), jahr: best.year };
    }
  }
  return null;
}

const dm = (t) => {
  const d = new Date(t);
  return `${d.getDate()}.${d.getMonth() + 1}.`;
};
const dmy = (t) => `${dm(t)}${new Date(t).getFullYear()}`;

// vorbei: der letzte Tag liegt vor heute
export const terminVorbei = (t, now = Date.now()) => Boolean(t && t.bis < startOfDay(now));

// bald: beginnt in den nächsten `days` Tagen oder ist schon vorbei (für den Filter «Termin bald»)
export const terminBald = (t, now = Date.now(), days = 7) => Boolean(t && daysBetween(startOfDay(now), t.von) <= days);

// kurz für die Übersicht: «heute», «morgen», «in 3 Tagen», «14.12.», «KW 50», «überfällig seit 2.12.»
export function terminText(t, now = Date.now()) {
  if (!t) return '';
  const today = startOfDay(now);
  const thisYear = new Date(now).getFullYear();
  if (t.kind === 'kw') {
    const label = `KW ${t.kw}${t.kw2 ? `–${t.kw2}` : ''}${t.jahr !== thisYear ? `/${t.jahr}` : ''}`;
    if (t.bis < today) return `überfällig (${label})`;
    if (t.von <= today) return `diese Woche (${label})`;
    return label;
  }
  const n = daysBetween(today, t.von);
  const short = (x) => (new Date(x).getFullYear() === thisYear ? dm(x) : dmy(x));
  if (t.bis < today) return `überfällig seit ${short(t.bis)}`;
  if (n < 0) return `läuft bis ${short(t.bis)}`; // Bereich «14.–18.12.», schon begonnen
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n < 7) return `in ${n} Tagen`;
  return new Date(t.von).getFullYear() === thisYear ? dm(t.von) : dmy(t.von);
}

// lang für den Listenkopf: «Mo 14.12.2026» bzw. «KW 50: Mo 7.12. – Fr 11.12.2026»
export function terminLang(t) {
  if (!t) return '';
  const wd = (x) => WEEKDAYS[new Date(x).getDay()];
  if (t.kind === 'kw') return `KW ${t.kw}${t.kw2 ? `–${t.kw2}` : ''}: ${wd(t.von)} ${dm(t.von)} – ${wd(t.bis)} ${dmy(t.bis)}`;
  if (t.bis !== t.von) return `${wd(t.von)} ${dm(t.von)} – ${wd(t.bis)} ${dmy(t.bis)}`;
  return `${wd(t.von)} ${dmy(t.von)}`;
}

// Abgabedatum (JJJJ-MM-TT) kurz: «3.12.» bzw. «3.12.2025»
export function datumKurz(iso, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const t = midnight(Number(m[1]), Number(m[2]), Number(m[3]));
  return Number(m[1]) === new Date(now).getFullYear() ? dm(t) : dmy(t);
}

// Abgabedatum wie das Listendatum: «05.12.2026»
export function datumCh(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

// heute als JJJJ-MM-TT (Ortszeit)
export function heuteIso(now = Date.now()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
