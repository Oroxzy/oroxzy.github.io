// Liefertermin erkennen (ohne DOM). Der Liefertermin bleibt Freitext («12.12.», «KW 50», «nach Abruf», «ab 14.12.
// vormittags»); für Übersicht, Filter «Termin bald» und Ordnung nimmt die App das erste Datum im Text.
//
// parseTermin(text, now) → null oder { von, bis, kind, kw?, jahr }   von/bis = Mitternacht (Ortszeit) des ersten und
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

// ohne Jahr: das Jahr, das am nächsten bei heute liegt («20.12.» im Januar = vergangener Dezember)
function nearest(now, make) {
  const y = new Date(now).getFullYear();
  let best = null;
  for (const year of [y - 1, y, y + 1]) {
    const t = make(year);
    if (t !== null && (best === null || Math.abs(t - now) < Math.abs(best.t - now))) best = { t, year };
  }
  return best;
}

const fullYear = (s) => (s.length === 2 ? 2000 + Number(s) : Number(s));

// 2026-12-12 | 12.12.2026, 12.12.26, 12.12. (mit Punkt am Schluss: «3.5 t» ist kein Datum) | KW 50, KW50, KW 50/2026
const PATTERN = /(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)|(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})(?![\d.]))?|\bKW\s?(\d{1,2})(?:\s?[/.-]\s?(\d{4}|\d{2})(?!\d))?(?!\d)/gi;

export function parseTermin(text, now = Date.now()) {
  const s = String(text || '').slice(0, 200);
  if (!s.trim()) return null;
  const today = startOfDay(now);
  for (const m of s.matchAll(PATTERN)) {
    if (m[1]) {
      const t = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
      if (t !== null) return { von: t, bis: t, kind: 'datum', jahr: Number(m[1]) };
    } else if (m[4]) {
      const d = Number(m[4]);
      const mo = Number(m[5]);
      if (m[6]) {
        const y = fullYear(m[6]);
        const t = validDate(y, mo, d);
        if (t !== null) return { von: t, bis: t, kind: 'datum', jahr: y };
      } else {
        const best = nearest(today, (y) => validDate(y, mo, d));
        if (best) return { von: best.t, bis: best.t, kind: 'datum', jahr: best.year };
      }
    } else if (m[7]) {
      const w = Number(m[7]);
      const best = m[8] ? ((y) => { const t = isoWeekMonday(y, w); return t === null ? null : { t, year: y }; })(fullYear(m[8])) : nearest(today, (y) => isoWeekMonday(y, w));
      if (best) {
        const fri = new Date(best.t);
        fri.setDate(fri.getDate() + 4);
        return { von: best.t, bis: fri.getTime(), kind: 'kw', kw: w, jahr: best.year };
      }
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
    const label = `KW ${t.kw}${t.jahr !== thisYear ? `/${t.jahr}` : ''}`;
    if (t.bis < today) return `überfällig (${label})`;
    if (t.von <= today) return `diese Woche (${label})`;
    return label;
  }
  const n = daysBetween(today, t.von);
  if (n < 0) return `überfällig seit ${new Date(t.von).getFullYear() === thisYear ? dm(t.von) : dmy(t.von)}`;
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n < 7) return `in ${n} Tagen`;
  return new Date(t.von).getFullYear() === thisYear ? dm(t.von) : dmy(t.von);
}

// lang für den Listenkopf: «Mo 14.12.2026» bzw. «KW 50: Mo 7.12. – Fr 11.12.2026»
export function terminLang(t) {
  if (!t) return '';
  const wd = (x) => WEEKDAYS[new Date(x).getDay()];
  if (t.kind === 'kw') return `KW ${t.kw}: ${wd(t.von)} ${dm(t.von)} – ${wd(t.bis)} ${dmy(t.bis)}`;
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
