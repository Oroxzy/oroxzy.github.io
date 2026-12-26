// Ausdruck / PDF von Eisenlister Web nach dem Muster der SSHV/SIA-Richtlinie (Anhang A):
//   Seite 1  Deckblatt: Projektverfasser mit Logo, Listen-Nr., Plan-Nr., Objekt/Bauteil, Unternehmer, Datum,
//            gez./gepr./rev., Stahlsorte, Zusammenzug Fix-/Lagerlängen und bearbeitet je Ø, Distanzkörbe
//   ab 2     Positionen mit Kopf (Stahlsorte, Plan-Nr., Listen-Nr., Seite x/n)
// Kopf des Deckblatts nach Wahl im Profil (kopf.js): A Logo links, B Logo rechts, C Kopfband; dazu wahlweise eine
// Fusszeile mit Kontakt auf jeder Seite. Der Aufbau nach Anhang A bleibt in allen Varianten gleich.
// Die App bricht die Seiten selbst um (feste Zeilenhöhe): so stimmt «Seite x/n» in jedem Browser, und der
// Tabellenkopf steht auch in Safari auf jeder Seite.
import { escapeHtml as esc, fixed } from '../shared/format.js';
import { summarize, positionFigures, kgPerM, DIAMETERS, rollText, summarizeAccessories } from './rebar-core.js';
import { summarizeMatten, matteFigures, BIEGE_STAB, mMass } from './matten.js';
import { matteSvg, biegeProfilSvg } from './matten-svg.js';
import { schnittPlan, schnittSvg, bildText, MAX_TEILE } from './matten-schnitt.js';
import { compactSvg } from './sketch.js';
import { revisionState, revisionSummary, revMarkSvg } from './revision.js';
import { listeGehalt, kgm3Text } from './gehalt.js';
import { sanitizeKopf, fussText, firmaStufe, kontaktZeilen, logoVerhaeltnis, textMm, textMmMin, stueckMin, stueckMax, textZeilen, PT_MM, LOGO_HOEHE } from './kopf.js';

export const ROWS_PER_PAGE = 10;

// Positionen auf Seiten verteilen (mindestens eine Positionsseite)
export function paginate(items, perPage = ROWS_PER_PAGE) {
  const pages = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}

const lines = (text) => String(text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
// Zeichenbreiten in Arial/Helvetica (print.css), Tausendstel em – Liberation Sans hat dieselben Masse. Unbekannte Zeichen
// zählen 1 em (lieber eine Zeile zu viel geschätzt).
const AW = (() => {
  const w = {};
  const set = (chars, v) => { for (const ch of chars) w[ch] = v; };
  set(' \u00a0!,./:;[\\]ftI', 278); set('ijl', 222); set("'", 191); set('"', 355); set('#$0123456789?_abdeghnopquäöüéèàâêëïîôû€–«»', 556);
  set('%', 889); set('&ABEKPSVXYÄÉ', 667); set('()-`r²³', 333); set('*', 389); set('+<=>~×', 584); set('@', 1015);
  set('CDHNRUwÜ', 722); set('FTZ', 611); set('GOQÖØ', 778); set('J', 500); set('L', 556); set('Mm', 833); set('W', 944);
  set('^', 469); set('cksvxyzç', 500); set('{}', 334); set('|', 260); set('°', 400); set('ßø', 611); set('…—', 1000); set('‘’', 222); set('“”', 333);
  return w;
})();
const charEm = (ch) => (AW[ch] ?? 1000) / 1000;
// Zeilen eines Textes in einer Zeile von w em: Umbruch an Leerzeichen (nicht am geschützten), zu lange Wörter irgendwo
// (print.css: overflow-wrap: anywhere) – wie der Browser, nach Breite statt nach Zeichenzahl
const wrapRows = (text, w) => lines(text).reduce((sum, line) => {
  let rows = 0;
  let used = Infinity;
  for (const word of line.split(/ +/).filter(Boolean)) {
    const ww = [...word].reduce((a, ch) => a + charEm(ch), 0);
    if (used + charEm(' ') + ww <= w) { used += charEm(' ') + ww; continue; }
    rows += 1;
    used = 0;
    if (ww <= w) { used = ww; continue; }
    for (const ch of word) { if (used + charEm(ch) > w) { rows += 1; used = charEm(ch); } else used += charEm(ch); }
  }
  return sum + Math.max(1, rows);
}, 0);
// Bemerkung in der 21 mm hohen Zelle (Positionen und gebogene Matten 30 mm breit, flache Matten 41 mm): Biegerolle auf
// eigener Zeile, darunter der Text. Die Stufe richtet sich nach den Zeilen; Textbreite 26.4 mm bzw. 37.4 mm (gemessen
// 26.75 mm in der 30-mm-Spalte, etwas Reserve). Stufen: Schrift pt, Zeilen in 21 mm (print.css, im Browser nachgemessen).
// Gesamtprüfung 26.12.2026: vorher nach Zeichen geschätzt – Bemerkungen mit langen Wörtern wurden ab etwa 100 Zeichen
// still abgeschnitten, 200 Zeichen immer; passt nicht einmal die kleinste Stufe, zeigt «…» das Ende an (print.css .voll).
const BEM_STEPS = [['', 8.5, 5], [' class="s"', 7.4, 6], [' class="xs"', 6.4, 8], [' class="xxs"', 5.4, 10]];
export const posBemClass = (roll, bem, textMm = 26.4) => {
  const text = String(bem || '').replace(/\s*\n\s*/g, ' ');
  const step = BEM_STEPS.find(([, pt, max]) => { const w = textMm / (pt * 0.352778); return wrapRows(roll, w) + wrapRows(text, w) <= max; });
  return step ? step[0] : ' class="xxs voll"';
};
const br = (text) => lines(text).map(esc).join('<br>');

// Platz auf dem Deckblatt in mm, nach css/print.css und im Browser nachgemessen (mit etwas Reserve): Was nicht
// mehr passt (viele Distanzkörbe, lange Bemerkung), kommt auf eigene Folgeseiten, statt unten abgeschnitten zu werden.
const PAGE_MM = 276;
const FOOT_MM = 6.5; // Fusszeile 4.7 mm und Abstand
const STRIP_MM = 14; // Kopfstreifen der Folgeseiten 11.4 mm und Abstand
const LINE_MM = 4.4; // Textzeile 9–9.5 pt, Zeilenabstand 1.3 (gemessen 4.1–4.4)
const RESERVE_MM = 4;
const NOTE_PER_LINE = 100; // Zeichen pro Zeile der Bemerkung über die volle Breite (gemessen ≈ 120)
const DK_HEAD_MM = 11.5 + 6.5; // Überschrift und Tabellenkopf
// feste Spalten (print.css .pp-dk): Typ ≈ 18 Zeichen, Bemerkungen ≈ 40 Zeichen pro Zeile
const dkRowMm = (z) => 2 + LINE_MM * Math.max(1, Math.ceil(String(z.bemerkung || '').length / 40), Math.ceil(String(z.art || '').length / 18));
const noteLineMm = (line) => Math.max(1, Math.ceil(line.length / NOTE_PER_LINE)) * LINE_MM;
const wrapped = (text, perLine) => lines(text).reduce((n, x) => n + Math.max(1, Math.ceil(x.length / perLine)), 0);

const REV_ON_COVER = 6;
const revRows = (l, n = REV_ON_COVER) => (n > 0 ? revisionState(l).perRev.slice(-n) : []);
const revRowMm = (r) => 1.8 + (r.text ? Math.ceil(r.text.length / 70) * 4.2 : 0) + Math.ceil(revisionSummary(r).length / 95) * 3.6;
const revBlockMm = (l, n) => {
  const rows = revRows(l, n);
  return rows.length ? 4 + 5.5 + rows.reduce((sum, r) => sum + revRowMm(r), 0) : 0;
};

// Revisionen auf dem Deckblatt (RL Anhang A: rev. im Kopf; hier zusätzlich, was sich geändert hat)
function revTable(l, n = REV_ON_COVER) {
  const all = revisionState(l).perRev;
  const rows = all.slice(-Math.max(1, n));
  if (!rows.length) return '';
  const older = all.length - rows.length;
  return `<table class="pp-revs"><thead><tr><th>rev.</th><th>Datum</th><th>Änderung${older ? ` <span>(${older} ältere Revisionen nicht aufgeführt)</span>` : ''}</th><th>gez.</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="c">${revMarkSvg(r.index, { size: 4.6, unit: 'mm', color: '#000' })}</td><td>${esc(r.datum)}</td><td>${r.text ? esc(r.text) : ''}${r.text && revisionSummary(r) ? '<br>' : ''}<span class="pp-rev-sum">${esc(revisionSummary(r))}</span></td><td>${esc(r.gez)}</td></tr>`).join('')}</tbody></table>`;
}

// Deckblatt ohne Distanzkörbe und Bemerkung in mm, vorsichtig geschätzt (Stufe ALT, wie bis Dezember 2026): Kopf mit
// Logo 18 mm, Projektverfasser (höchstens 10 Zeilen, print.css) oder Listen-/Plan-Nr.; Objekt; Unternehmer und Datum;
// Zusammenzug; Revisionen; Reserve. Profile ohne gewählten Kopf teilen die Seiten damit genau wie bisher auf (planCover).
function coverFixedMm(model, s, profile, nRev = REV_ON_COVER) {
  const p = model.projekt;
  const l = p.listen[0];
  // Kopf: Logo, Projektverfasser (höchstens 10 Zeilen, print.css) oder Listen-/Plan-Nr.; dazu Linie und Abstand
  const head = Math.max(profile && profile.logo ? 18 : 0, Math.min(10, wrapped(p.verfasser, 45)) * LINE_MM, 12) + 3.5;
  const objLines = [p.objekt, l.bauteil, p.adresse].reduce((n, x) => n + wrapped(x, 80), 0);
  const object = objLines ? 8 + 5.5 * objLines : 4;
  // Unternehmer (höchstens 10 Zeilen), Datum/gez./gepr./rev. je 4.75 mm
  const meta = Math.max(18, 6.5 + Math.min(10, wrapped(p.unternehmer, 50)) * LINE_MM, (4 + (l.liefertermin ? 1 : 0)) * 4.75) + 5;
  const gehalt = listeGehalt(l, 0).m3 ? 6 : 0; // Zeile Bewehrungsgehalt
  let sum;
  if (Number.isInteger(s.matRows)) {
    // Mattenliste: Titel, Kopf, je Typ eine Zeile (lange Typnamen zweizeilig), Fuss mit 2–3 Zeilen
    sum = 7.5 + 7 + Math.max(1, s.matRows) * 6.2 + (s.matFoot || 2) * 5.6 + gehalt;
  } else {
    const used = new Set([...s.fix.map((r) => r.ds), ...s.bearb.map((r) => r.ds)]);
    const rows = new Set([...DIAMETERS, ...used]).size;
    sum = 7.5 + 29 + rows * 5.6 + gehalt; // Titel und Tabelle (13 Ø gemessen 101.6 mm)
  }
  return head + object + meta + sum + revBlockMm(l, nRev) + RESERVE_MM;
}

// ---------- Knappe Schätzung (Stufe KNAPP) ----------
// Im Browser nachgemessen (print.css bei 188 mm Breite), Zeilen aus den Arial-Breiten (kopf.js textZeilen) und der
// wirklichen Spaltenbreite: so genau, dass ein grösserer Kopf (B, C, Logo bis 35 mm) oder die Fusszeile das Deckblatt
// nicht unnötig leert, mit 2 mm Reserve und 0.8 mm Luft über der Fusszeile, damit nie etwas darunter rutscht.
const K = Object.freeze({
  line9: 9 * 1.3 * PT_MM, // 4.13: Projektverfasser, Unternehmer, Datum …, Bemerkung (9 pt, Zeilenabstand 1.3)
  line95: 9.5 * 1.3 * PT_MM, // 4.36: Zellen der Distanzkörbe
  nrZeile: 13 * 1.3 * PT_MM, nrLabel: 8.5 * 1.3 * PT_MM, nrGap: 1, // Listen-/Plan-Nr.: Zeile 13 pt fett, Beschriftung 8.5 pt (gemessen 12.77 / 24.76)
  headRule: 3.28, // Abstand und Linie unter dem Kopf (gemessen 3.265: die Linie 0.4 mm wird zu 1 px)
  band: 2.9 + 3, // Kopfband: Abstand und Linie, Abstand zum Kopf darunter
  verfasserMax: 42, // print.css .pp-verfasser > div
  objMargin: 8, objFirst: 5.55, objLine: 4.82, // Objekt: Abstände; Zeile mit 12 pt fett; Bauteil/Adresse 10.5 pt
  unternehmerBox: 7.05, unternehmerMin: 18, unternehmerMax: 48, metaCell: 0.6, metaGap: 5,
  // Revisionen: Abstand, Tabellenkopf; Zeile: Rand + Zeilen à 8.5 pt (auch die Zusammenfassung in 7.5 pt) bzw. Dreieck
  // (gemessen: Kopf mit Linien 5.62, Zeile mit 1/2/3/4 Zeilen 6.59/9.25/13.15/17.04 mm)
  revHead: 4 + 5.62, revRow: 1.46, revLine: 3.9, revMark: 5.13,
  sumTitle: 7.28, stabSumHead: 15.65, matSumHead: 6.01, sumRow: 5.4, sumFoot: 6.0, matRand: 0.27, // Zeile mit Umbruch: Zeilen + Linie 1 px (gemessen 2/3 Zeilen 8.98/13.34 mm)
  strip: 11.75 + 2.25, stripZeile: 12 * 1.3 * PT_MM, // Kopfstreifen einzeilig mit Abstand darunter; jede weitere Zeile des Werts
  dkHead: 11.05 + 6.05, dkRow: 1.87, // Überschrift mit Abständen, Tabellenkopf und Linien; Zeile: Rand + Zeilen à 9.5 pt (gemessen 1.86)
  noteHead: 4, more: 8.13, // Bemerkung: Abstand; Verweis «siehe Seite …» mit Abstand (gemessen 8.124)
  foot: 4.7 + 0.8, footK: 8.45 + 0.8, luft: 0.8, // Fusszeile (gemessen 4.7 / mit Kontakt 8.44) und Luft darüber
  reserve: 2,
});
// Spalten in mm ohne Innenabstand (print.css): Unternehmer, Distanzkörbe Typ und Bemerkungen, Revision Änderung/Datum/gez.,
// Typ im Zusammenzug Matten – im Browser gemessen (Breite des Inhalts; eine Linie von 0.3 mm wird zu 1 px, in der Tabelle
// je Seite die Hälfte), abgerundet: 91.488 / 32.742 / 80.483 / 132.482 / 18.740 / 14.742 / 76.489
const COL = { unternehmer: 91.48, dkTyp: 32.73, dkBem: 80.47, revText: 132.47, revDatum: 18.73, revGez: 14.73, matTyp: 76.48 };
// Zeilen eines Feldes ohne overflow-wrap: anywhere (print.css): ein zu langes Wort bricht nur an seinen Trennstellen um
const zeilen = (text, widthMm, pt, fett = false) => textZeilen(text, widthMm, pt, fett, 0, false);
const zeilenVon = (text, widthMm, pt, fett = false) => lines(text).reduce((n, x) => n + zeilen(x, widthMm, pt, fett), 0);
// Zeile des Mattenzusammenzugs (print.css .pp-matsum: Typ-Spalte 80 mm, 9.5 pt, Zeile mindestens 5.4 mm)
const matSumRowMm = (typ) => Math.max(K.sumRow, zeilen(typ, COL.matTyp, 9.5) * K.line95 + K.matRand);

// Kopfstreifen der Folgeseiten (print.css .pp-strip: Raster 30 mm | 1fr | 1fr | 16 mm, Rand 0.4 mm = 1 px; je Feld 2 mm
// Innenabstand, Linie 1 px, Beschriftung 7.5 pt und Wert 12 pt fett): eine lange Listen- oder Plan-Nr. bricht um und macht
// den Streifen höher. Die beiden Felder 1fr teilen sich den Platz; ist der kleinste Inhalt eines Feldes (min-content: sein
// längstes untrennbares Stück) breiter als die Hälfte, bekommt es diese Breite und das andere den Rest, nie weniger als
// sein eigenes kleinstes Stück (CSS Grid). Jedes Feld rechnet mit der schmalsten Breite, die es so bekommen kann: das
// eigene Stück nach unten (stueckMin), das des Nachbarn nach oben (stueckMax) – ein langes Wort, das nach «-» umbrechen
// kann, nimmt dem Nachbarn nur sein längstes Stück.
const PX_MM = 25.4 / 96;
const STRIP_FR = (188 - 2 * PX_MM - 30 - 16) / 2; // 1fr (gemessen Inhalt 66.48 mm)
const STRIP_RAND = 4 + PX_MM; // Innenabstand und Linie je Feld
const stripFeld = (label, wert) => ({
  lo: Math.max(stueckMin(label, 7.5), stueckMin(wert, 12, true)) + STRIP_RAND,
  hi: Math.max(stueckMax(label, 7.5), stueckMax(wert, 12, true)) + STRIP_RAND,
});
// Passen die längsten untrennbaren Stücke beider Nr. nicht nebeneinander (Summe über 2 × 1fr, nach oben gerechnet), liefe
// der Streifen über die Seite hinaus: Listen-Nr. abgeschnitten, «n/m» ausserhalb (Gesamtprüfung 26.12.2026, O-2). Dann
// «pp-strip lang» (print.css): beide Felder gleich breit, eine Nr. bricht notfalls mitten im Wort um. Sonst bleibt alles wie bisher.
export function stripLang(l) {
  return stripFeld('Plan Nr.', l.planNr).hi + stripFeld(listLabel(l), l.listeNr).hi > 2 * STRIP_FR;
}
export function stripMm(l) {
  if (stripLang(l)) {
    const w = STRIP_FR - STRIP_RAND;
    const rows = Math.max(zeilen(l.sorte, 30 - STRIP_RAND, 12, true), textZeilen(l.planNr, w, 12, true), textZeilen(l.listeNr, w, 12, true));
    return K.strip + (rows - 1) * K.stripZeile;
  }
  const plan = stripFeld('Plan Nr.', l.planNr);
  const liste = stripFeld(listLabel(l), l.listeNr);
  const breite = (a, b) => Math.max(a.lo, Math.min(STRIP_FR, 2 * STRIP_FR - b.hi)) - STRIP_RAND;
  const rows = Math.max(zeilen(l.sorte, 30 - STRIP_RAND, 12, true), zeilen(l.planNr, breite(plan, liste), 12, true), zeilen(l.listeNr, breite(liste, plan), 12, true));
  return K.strip + (rows - 1) * K.stripZeile;
}

// Logo-Grösse im Druck in mm (print.css .pp-logo: höchstens logoMm hoch und LOGO_W_MM breit, Seitenverhältnis bleibt, nie
// vergrössert – eine kleine Datei bliebe unscharf): aus den Bildmassen, wie der Browser sie zeigt (kopf.js logoVerhaeltnis,
// 1 px = 0.265 mm). w, h: so gross wird das Logo; wMin: so schmal kann es höchstens werden (0, wenn nicht sicher bekannt).
// Sind die Masse sicher bekannt, setzt logoImg beim gewählten Kopf genau w × h (auf 0.01 mm aufgerundet) als festen Rahmen:
// so bleibt der Kopf gleich hoch, auch wenn der Browser das Bild nicht anzeigen kann (Datei beschädigt). Unlesbar: die
// volle Box, wMin 0.
export const LOGO_W_MM = { A: 45, B: 80, C: 60 }; // höchstens so breit (print.css .pp-logo, Inline-Stil)
const RUNDUNG = 0.01; // der Browser rundet Grössen auf 1/64 px (0.004 mm): so viel höher kann ein Logo werden
const auf = (x) => Math.ceil(x * 100 - 1e-6) / 100; // fester Rahmen in 0.01 mm
export function logoMass(profile, variante, logoMm) {
  const maxW = LOGO_W_MM[variante];
  const v = profile && profile.logo ? logoVerhaeltnis(profile.logo) : null;
  if (!v) return { h: logoMm, w: maxW, wMin: 0 };
  if (v.nurVerhaeltnis) {
    // Breite und Höhe in derselben Einheit: Chrome zeichnet das Bild in deren Verhältnis (rBild) – ein Rahmen im viewBox-Verhältnis
    // verkleinerte es mit object-fit: contain auf 1 × 2.6 mm (Änderungsprüfung 8, Ä8-1)
    const r = v.rBild || v.r;
    const w = auf(Math.min(maxW, logoMm / r));
    return { w, h: auf(w * r), wMin: w, fest: true };
  }
  const fit = (w, h) => { const s = Math.min(1, maxW / w, logoMm / h); return { w: w * s, h: h * s }; };
  const a = fit(v.w * PX_MM, v.h * PX_MM);
  if (!v.unsicher) return { w: auf(a.w), h: auf(a.h), wMin: auf(a.w), fest: true };
  const b = fit(v.h * PX_MM, v.w * PX_MM); // EXIF nicht lesbar: auch die andere Lage
  return { w: Math.max(a.w, b.w), h: Math.max(a.h, b.h), wMin: 0 };
}

// Kopfband (Kopf C): Logo, Firmenname (16/13/11 pt fett, Zeilenabstand 1.15, höchstens 4 Zeilen) und Kontakt (8 pt, Spalte
// bis 62 mm, rechts) nebeneinander – das Höchste zählt. kompakt (sehr volles Deckblatt): Firmenname und Kontakt je eine Zeile.
// Der Firmenname bekommt, was Logo und Kontakt höchstens brauchen; der Kontakt bricht erst über 62 mm um.
const KONTAKT_W_MM = 62;
const KONTAKT_PT = 8;
const FIRMA_ROWS = 4;
function bandMm(kopf, profile, logoMm, kompakt = false) {
  const logo = Boolean(profile && profile.logo);
  const zeilen = kontaktZeilen(kopf.kontakt);
  if (!logo && !kopf.firma && !zeilen.length) return 0;
  const box = logo ? logoMass(profile, 'C', logoMm) : { h: 0, w: 0 };
  const [, pt] = firmaStufe(kopf.firma);
  const kontaktW = zeilen.length ? Math.min(KONTAKT_W_MM, Math.max(...zeilen.map((z) => textMm(z, KONTAKT_PT)))) : 0;
  const width = Math.max(10, 188 - (logo ? box.w + 4 : 0) - (zeilen.length ? kontaktW + 5 : 0));
  const firmaRows = kompakt ? 1 : Math.min(FIRMA_ROWS, textZeilen(kopf.firma, width, pt, true));
  const firmaMm = kopf.firma ? firmaRows * pt * 1.15 * PT_MM : 0;
  const kontaktRows = kompakt ? 1 : zeilen.reduce((n, z) => n + textZeilen(z, KONTAKT_W_MM, KONTAKT_PT), 0);
  const kontaktMm = zeilen.length ? kontaktRows * KONTAKT_PT * 1.3 * PT_MM : 0;
  return Math.max(box.h + (logo ? RUNDUNG : 0), firmaMm, kontaktMm) + K.band;
}

// Kopf wie im Browser (print.css .pp-cover-head: flex mit 6 mm Abstand): Projektverfasser und Nr. so breit wie ihr Text;
// ist beides zusammen breiter als 182 mm, schrumpfen sie im Verhältnis ihrer Breite, nie unter ihr längstes untrennbares
// Stück. Jede Spalte rechnet mit der schmalsten Breite, die ihr das Layout lassen kann – unabhängig davon, wie genau die
// Nachbarspalte geschätzt ist: der eigene Text so schmal (kopf.js textMmMin, stueckMin), der andere so breit (textMm,
// stueckMax), wie er sein kann. Darin brechen Text und Nr. um (textZeilen, sicher gerechnet).
const woerter = (text) => String(text || '').split(/[ \t\n\r\f]+/).filter(Boolean); // nicht am geschützten Leerzeichen
const wortMax = (text, pt, fett = false) => Math.max(0, ...woerter(text).map((x) => textMm(x, pt, fett)));
// Breiten einer Spalte: max-content (max nach oben, maxLo nach unten) und min-content (min, minLo)
function breiten(texte, pt, fett = false) {
  const m = (f) => Math.max(0, ...texte.map((x) => f(x, pt, fett)));
  return { max: m(textMm), maxLo: m(textMmMin), min: m(stueckMax), minLo: m(stueckMin) };
}
const plus = (b, d) => ({ max: b.max + d, maxLo: b.maxLo + d, min: b.min + d, minLo: b.minLo + d });
const EPS = 1e-6; // Rundung beim Vergleich: bekommt eine Spalte genau ihre ganze Breite, bricht nichts um
// schmalste Breite der Flex-Spalte a neben b (flex: 0 1 auto, zusammen avail): passen beide, ihr ganzer Text; sonst ihr Anteil
// (eigener Text schmal, der andere breit gerechnet), höchstens was die andere mit ihrem längsten Stück übrig lässt, und nie
// weniger als ihr eigenes kleinstes Stück oder was die andere ganz übrig lässt
function flexBreite(a, b, avail) {
  if (a.max + b.max <= avail + EPS) return a.max;
  const anteil = avail * a.maxLo / Math.max(1e-9, a.maxLo + b.max);
  return Math.max(0, a.minLo, avail - b.max, Math.min(anteil, avail - b.min));
}
// Listen-/Plan-Nr. (print.css .pp-nr: Raster auto/auto, 4 mm Abstand): Beschriftungen 8.5 pt, Nummern 13 pt fett
// breitestes Zeichen: kleinste Breite eines Textes mit overflow-wrap: anywhere (Deckblatt «lang»)
const zeichenMax = (texte, pt, fett = false, f = textMm) => Math.max(0, ...texte.flatMap((x) => [...String(x)].map((ch) => f(ch, pt, fett))));
function nrMass(l, lang = false, nrMin = 0) {
  const labels = [listLabel(l), 'Zu Plan Nr.'];
  const nums = [l.listeNr || '', l.planNr || ''];
  const lab = breiten(labels, 8.5);
  const num0 = breiten(nums, 13, true);
  const num = lang ? { ...num0, min: Math.max(nrMin, zeichenMax(nums, 13, true)), minLo: Math.max(nrMin, zeichenMax(nums, 13, true, textMmMin)) } : num0;
  return { labels, nums, lab, num, lang, box: { max: lab.max + 4 + num.max, maxLo: lab.maxLo + 4 + num.maxLo, min: lab.min + 4 + num.min, minLo: lab.minLo + 4 + num.minLo } };
}
// Rasterspalten auto/auto in der Breite avail (CSS Grid): jede Spalte so breit wie ihr kleinstes Stück, der Rest zu gleichen
// Teilen, bis eine ihren ganzen Text fasst; passen beide, wird der Rest geteilt. Gibt die Breite der Beschriftungen.
function rasterLinks(avail, lMin, lMax, nMin, nMax) {
  const frei = avail - lMin - nMin;
  if (frei <= 0) return lMin;
  if (lMax + nMax <= avail + EPS) return lMax + Math.max(0, avail - lMax - nMax) / 2;
  return Math.min(lMax, Math.max(lMin + frei / 2, avail - nMax));
}
// Höhe der Nr. in der Breite w: eine Spalte, die sicher ihren ganzen Text fasst (beide passen, oder sie ist beim Verteilen
// sicher zuerst voll), bricht nicht um; sonst jede Rasterspalte so schmal, wie sie werden kann (eigene Texte schmal, die der
// anderen Spalte breit gerechnet). Eine umbrechende Beschriftung (8.5 pt) steht auf der Grundlinie der Nr. (13 pt) und reicht
// darum um den Unterschied der Zeilenhöhen tiefer. Keine Spalte bricht mitten im Wort um. Ohne Nummer ist die Zeile so hoch
// wie ihre Beschriftung (gemessen: Nr. mit leerer Plan-Nr. 10.85 statt 12.92 mm).
function nrHoehe(n, w) {
  const avail = w - 4;
  const { lab: L, num: N } = n;
  const labGanz = avail - N.max + EPS >= L.max || (avail + L.minLo - N.min) / 2 + EPS >= L.max;
  const numGanz = avail - L.max + EPS >= N.max || (avail + N.minLo - L.min) / 2 + EPS >= N.max;
  const lw = labGanz ? Infinity : Math.max(0.1, rasterLinks(avail, L.minLo, L.maxLo, N.min, N.max));
  const nw = numGanz ? Infinity : Math.max(0.1, avail - rasterLinks(avail, L.min, L.max, N.minLo, N.maxLo));
  const row = (i) => (!n.nums[i] ? textZeilen(n.labels[i], lw, 8.5, false, 0, false) * K.nrLabel
    : Math.max(textZeilen(n.labels[i], lw, 8.5, false, 0, false) * K.nrLabel + K.nrZeile - K.nrLabel, textZeilen(n.nums[i], nw, 13, true, 0, Boolean(n.lang)) * K.nrZeile));
  return row(0) + row(1) + K.nrGap;
}

// Kopf des Deckblatts in mm (knapp, ohne Objekt) und seine Teile. Projektverfasser 9 pt, höchstens 42 mm, A mit Logo davor;
// Nr. rechts. B: rechts das Logo über der Nr. (die Spalte nie schmaler als das Logo); C: Kopfband darüber. Bei einem
// gewählten Kopf hat ein SVG nur mit viewBox seine Grösse im Inline-Stil (logoImg). bisher: Kopf wie bis 83b16b9 ohne
// Inline-Stil – dort zählt ein solches SVG für die Breite des Projektverfassers nicht mit und nimmt dann doch bis 45 mm
// davon (der Text wird schmaler, oft nur ein Wort je Zeile).
// Passen das längste untrennbare Stück des Projektverfassers (needV) und das der Nr. (needN; beide nach oben gerechnet)
// nicht nebeneinander in den Platz R (ohne Logo vor dem Projektverfasser, Beschriftungen und Abstand der Nr.; bei Kopf B
// höchstens bis zum Logo rechts), liefe sonst die Nr. über die Seite (O-3) oder der Projektverfasser würde verdeckt bzw.
// abgeschnitten (F1, Kopf B). Dann bekommt jede Seite ihren Bedarf, aber nur bis zur Hälfte von R, mehr, soweit die andere
// weniger braucht; Mindestbreiten (min-width) halten das fest, was darüber hinausgeht, bricht mitten im Wort um
// (overflow-wrap: anywhere, print.css «lang»). 'nr': der Projektverfasser behält ganze Wörter, nur die Nr. bricht (Ä2-4: mit
// breitem Logo sonst auf 4 mm gedrückt); 'beide': auch sein längstes Wort bricht (Ä3-1, Abnahme N3: ein langes Wort drückte
// die Nr. sonst auf 12–55 mm, «5012 / 7- / 101.1», Kopf bis 117 mm). '' = alles wie bisher.
// Kopf wie bisher (bisher) mit einem SVG nur mit viewBox vor dem Projektverfasser: das Logo hat dort keinen Inline-Stil (Druck
// byteweise wie 83b16b9, Test K2-3), nimmt 45 mm, zählt für die Breite der Spalte aber nicht mit – eine Mindestbreite am Text
// schob ihn über die Nr. (Ä4-1), ohne Mindestbreite wurde er auf 12–19 mm gedrückt (Ä5-1, live so). Dort gilt die Mindestbreite
// darum für die ganze Spalte (spalte: Logo + 4 mm + Projektverfasser), nur wenn ohnehin etwas umbricht. Nicht bei einer Grösse in
// ex/ch/vw … (groesseOffen): dort ist die Logobreite unbekannt (z. B. 15 mm statt 45, oder gar nicht sichtbar) – wie 4c4515d nur
// die Nr. umbrechen, ohne Mindestbreiten (Änderungsprüfung 6, Ä6-2, Ä6-3)
export function kopfBreiten(p, profile, kopf = sanitizeKopf(profile && profile.kopf), logoMm = kopf.logoHoehe, bisher = false) {
  if (bisher && kopf.variante === 'A' && profile && profile.logo && logoMm === LOGO_HOEHE.standard && (logoVerhaeltnis(profile.logo) || {}).nurVerhaeltnis) {
    const kb = kopfBreiten(p, profile, kopf, logoMm);
    if (logoVerhaeltnis(profile.logo).groesseOffen) return { art: kb.art && 'nr', v: 0, n: 0 };
    return kb.v ? { ...kb, spalte: Math.ceil((logoMass(profile, 'A', logoMm).w + 4 + kb.v) * 100) / 100 } : kb;
  }
  const zeilen = lines(p.verfasser).length ? lines(p.verfasser) : ['Projektverfasser'];
  const t = breiten(zeilen, 9);
  const n = nrMass(p.listen[0]);
  const logo = Boolean(profile && profile.logo);
  const avail = 188 - 6;
  const logoB = kopf.variante === 'B' && logo ? logoMass(profile, 'B', logoMm).w : 0;
  const vor = kopf.variante === 'A' && logo ? logoMass(profile, 'A', logoMm).w + 4 : 0;
  if (t.min + vor + Math.max(logoB, n.box.min) <= avail) return { art: '', v: 0, n: 0 };
  const ab = (x) => Math.max(0, Math.floor(x * 100) / 100);
  // ganze Wörter im Projektverfasser, solange der Nr. ihr Mass nach unten gerechnet bleibt («M-50127-101.1» trennt der Browser
  // nach «50127-») oder 80 % der Hälfte (Änderungsprüfung 4, Ä4-2: sonst brachen nahe der Grenze beide, ohne dass die Nr. ganz
  // blieb) – zuerst mit ganzer Beschriftung («Betonstahlliste Nr.» einzeilig, Ä4-3), sonst darf sie umbrechen wie live
  for (const lab of [n.lab.max, n.lab.min]) {
    const Rl = avail - vor - lab - 4;
    const raum = Rl - t.min; // Kopf B: das Logo steht nicht neben der Nr., es begrenzt nur den Projektverfasser
    // v: Mindestbreite des Projektverfassers – sonst drückt eine lange Nr. (max-content) die Spalte unter das Wort, das dann
    // rechts abgeschnitten wird (overflow: hidden)
    if (t.min <= avail - vor - logoB && raum >= Math.min(n.num.minLo, 0.4 * Rl)) return { art: 'nr', v: Math.ceil(t.min * 100) / 100, n: ab(Math.min(n.num.min, raum, Rl / 2)) };
  }
  const R = avail - vor - n.lab.max - 4;
  const halb = R / 2;
  // sonst passt das Wort ohnehin nicht ganz neben die Nr.: es bekommt als Untergrenze nur die Hälfte, den Rest verteilt der
  // Browser nach Breite (Änderungsprüfung 4, Ä4-4: sonst nahm es fast alles, blieb doch zweizeilig und drückte die Nr.)
  const v = Math.min(t.min, avail - vor - logoB, halb);
  return { art: 'beide', v: ab(v), n: ab(Math.min(n.num.min, R - v)) };
}
export const kopfLang = (...args) => kopfBreiten(...args).art;
export function kopfTeile(p, profile, kopf = sanitizeKopf(profile && profile.kopf), logoMm = kopf.logoHoehe, kompakt = false, bisher = false) {
  const l = p.listen[0];
  const logo = Boolean(profile && profile.logo);
  const zeilen = lines(p.verfasser).length ? lines(p.verfasser) : ['Projektverfasser'];
  const kb = kopfBreiten(p, profile, kopf, logoMm, bisher);
  const lang = kb.art;
  const t0 = breiten(zeilen, 9);
  const t = lang === 'beide' ? { ...t0, min: Math.max(kb.v, zeichenMax(zeilen, 9)), minLo: Math.max(kb.v, zeichenMax(zeilen, 9, false, textMmMin)) } : t0;
  const n = nrMass(l, Boolean(lang), kb.n);
  const avail = 188 - 6;
  let col;
  let nrW;
  let logoH = 0;
  if (kopf.variante === 'B') {
    const box = logo ? logoMass(profile, 'B', logoMm) : { w: 0, h: 0, wMin: 0 };
    const rechts = { max: Math.max(box.w, n.box.max), maxLo: Math.max(box.wMin, n.box.maxLo), min: Math.max(box.w, n.box.min), minLo: Math.max(box.wMin, n.box.minLo) };
    const v = t; // Projektverfasser min-width: auto (print.css, Abnahme 2 N6) – schrumpft nicht unter sein längstes Wort
    col = flexBreite(v, rechts, avail);
    nrW = flexBreite(rechts, v, avail);
    logoH = logo ? box.h + RUNDUNG + 2 : 0;
  } else if (kopf.variante === 'A' && logo && bisher && (logoVerhaeltnis(profile.logo) || {}).nurVerhaeltnis) {
    const lv = logoVerhaeltnis(profile.logo);
    const { r, groesseOffen, eigeneGroesse } = lv;
    const v = plus(t, 4);
    // Grösse in ex/ch/vw … (groesseOffen): ohne Inline-Stil hängt die Logobreite von Schrift bzw. Fenster ab – hier der ungünstigste
    // Fall, bis 45 mm breit und 18 mm hoch (Ä7-1: mit 6 mm gerechnet, 45 mm gezeigt, Seite lief unten über); passt der alte Druck
    // so nicht, teilt planCover knapp auf (Änderungsprüfung 8: nicht immer knapp – Ä8-2)
    const wLogo = groesseOffen ? LOGO_W_MM.A : Math.min(LOGO_W_MM.A, logoMm / r);
    // schrumpft nichts, ist der Projektverfasser so breit wie sein Text – hier nach unten gerechnet: davon nimmt das Logo
    const S = kb.spalte || 0; // Mindestbreite der ganzen Spalte (kopfBreiten, Ä5-1): Logo dann ganz, die Nr. bekommt den Rest
    const wv = Math.max(S, v.max + n.box.max <= avail + EPS ? v.maxLo : flexBreite(v, n.box, avail));
    col = wv - 4 - wLogo;
    nrW = S ? Math.min(flexBreite(n.box, v, avail), avail - S) : flexBreite(n.box, v, avail);
    logoH = (S ? Math.min(logoMm, LOGO_W_MM.A * r) : Math.min(logoMm, LOGO_W_MM.A * r, v.max * r)) + RUNDUNG;
    if (groesseOffen) {
      // womöglich mit eigener Grösse (bis wLogo breit): zählt dann für die Breite des Projektverfassers mit – je Spalte der
      // ungünstigere Fall; nach der Schrift bemessen (eigeneGroesse) gibt es nur diesen Fall, am schmalsten mit wLogo
      const v2 = plus(t, 4 + wLogo);
      const col2 = Math.max(S, flexBreite(v2, n.box, avail)) - 4 - wLogo;
      const nr2 = S ? Math.min(flexBreite(n.box, v2, avail), avail - S) : flexBreite(n.box, v2, avail);
      col = eigeneGroesse ? col2 : Math.min(col, col2);
      nrW = eigeneGroesse ? nr2 : Math.min(nrW, nr2);
      logoH = logoMm + RUNDUNG;
    }
  } else {
    const box = kopf.variante === 'A' && logo ? logoMass(profile, 'A', logoMm) : null;
    const vor = box ? box.w + 4 : 0;
    const v = plus(t, vor);
    col = flexBreite(v, n.box, avail) - vor;
    nrW = flexBreite(n.box, v, avail);
    logoH = box ? box.h + RUNDUNG : 0;
  }
  col = Math.max(0.1, col);
  const rows = zeilen.reduce((sum, x) => sum + textZeilen(x, col, 9, false, 0, lang === 'beide'), 0);
  const text = Math.min(K.verfasserMax, rows * K.line9);
  const nr = nrHoehe(n, Math.min(nrW, 188));
  const band = kopf.variante === 'C' ? bandMm(kopf, profile, logoMm, kompakt) : 0;
  const hoehe = kopf.variante === 'B' ? Math.max(text, logoH + nr) : Math.max(logoH, text, nr);
  return { mm: band + hoehe + K.headRule, band, text, nr, logoH, col, nrW: Math.min(nrW, 188) };
}
export const headMm = (...args) => kopfTeile(...args).mm;

// Objekt (12 pt fett), Bauteil und Adresse (10.5 pt) über die ganze Breite; ohne alles bleibt nur der Abstand
function objektMm(p, l) {
  if (!p.objekt && !l.bauteil && !p.adresse) return 4;
  const rest = (l.bauteil ? zeilen(l.bauteil, 188, 10.5) : 0) + (p.adresse ? zeilen(p.adresse, 188, 10.5) : 0);
  return K.objMargin + zeilen(p.objekt, 188, 12, true) * K.objFirst + rest * K.objLine;
}

// Unternehmer (Kasten, 9 pt, 18–48 mm hoch) neben Datum, gez., gepr., rev., Liefertermin (55 mm, lange Werte umbrechen)
function metaMm(p, l) {
  const box = Math.min(K.unternehmerMax, Math.max(K.unternehmerMin, K.unternehmerBox + zeilenVon(p.unternehmer, COL.unternehmer, 9) * K.line9));
  const rows = [['Datum:', l.datum], ['gez.:', l.gez], ['gepr.:', l.gepr], ['rev.:', l.rev], ...(l.liefertermin ? [['Liefertermin:', l.liefertermin]] : [])];
  const th = Math.max(...rows.map(([k]) => textMm(k, 9, true))) + 2;
  const table = rows.reduce((sum, [, v]) => sum + zeilen(v, Math.max(10, 55 - th - 2), 9) * K.line9 + K.metaCell, 0);
  return Math.max(box, table) + K.metaGap;
}

// Zeile der Revisionen: Änderung (8.5 pt) und Zusammenfassung (7.5 pt, je Zeile so hoch wie 8.5 pt), Datum, gez., Dreieck
const revZeileMm = (r) => {
  const summary = revisionSummary(r);
  const text = (r.text ? zeilen(r.text, COL.revText, 8.5) : 0) + (summary ? zeilen(summary, COL.revText, 7.5) : 0);
  const n2 = Math.max(text, zeilen(r.datum, COL.revDatum, 8.5), zeilen(r.gez, COL.revGez, 8.5));
  return K.revRow + Math.max(K.revMark, n2 * K.revLine);
};
const revKnappMm = (l, n) => {
  const rows = revRows(l, n);
  return rows.length ? K.revHead + rows.reduce((sum, r) => sum + revZeileMm(r), 0) : 0;
};
const dkRowKnapp = (z) => K.dkRow + K.line95 * Math.max(textZeilen(z.art, COL.dkTyp, 9.5), textZeilen(z.bemerkung, COL.dkBem, 9.5));
// Zeile der Bemerkung über die ganze Breite; die erste einer Seite beginnt hinter «Bemerkung (Fortsetzung):» (fett)
const noteLineKnapp = (line, first = false) => textZeilen(line, 188, 9, false, first ? textMm('Bemerkung (Fortsetzung): ', 9, true) : 0, false) * K.line9;
const dkKnappMm = (list) => (list.length ? K.dkHead + list.reduce((sum, z) => sum + dkRowKnapp(z), 0) : 0);
const noteKnappMm = (list) => (list.length ? K.noteHead + list.reduce((sum, x, i) => sum + noteLineKnapp(x, i === 0), 0) : 0);

// Zusammenzug in Teilen (knapp): Titel mit Tabellenkopf, je Zeile die Höhe (Ø bzw. Mattentyp; ein langer Typname – eigener
// Typ bis 40 Zeichen, dazu das Format – bricht in der Spalte um), Fuss mit Totalen und Bewehrungsgehalt
function sumTeile(model, s) {
  const l = model.projekt.listen[0];
  const gehalt = listeGehalt(l, 0).m3 ? K.sumFoot : 0;
  if (Number.isInteger(s.matRows)) {
    const typen = s.matTypen && s.matTypen.length ? s.matTypen : [''];
    return { kopf: K.sumTitle + K.matSumHead, zeilen: typen.map((t) => matSumRowMm(t)), fuss: (s.matFoot || 2) * K.sumFoot + gehalt };
  }
  const rows = new Set([...DIAMETERS, ...s.fix.map((r) => r.ds), ...s.bearb.map((r) => r.ds)]).size;
  return { kopf: K.sumTitle + K.stabSumHead, zeilen: new Array(rows).fill(K.sumRow), fuss: 2 * K.sumFoot + gehalt };
}
// Höhe des Zusammenzugs auf dem Deckblatt: ganz, oder (cut) nur Titel, Kopf und die ersten cut Zeilen – der Rest steht mit
// dem Fuss auf der nächsten Seite (planWith)
const sumMm = (t, cut = null) => t.kopf + t.zeilen.slice(0, cut === null ? t.zeilen.length : cut).reduce((mm, x) => mm + x, 0) + (cut === null ? t.fuss : 0);

function coverKnappMm(model, s, profile, kopf, nRev, logoMm, kompakt, bisher = false, cut = null, teile = sumTeile(model, s)) {
  const p = model.projekt;
  const l = p.listen[0];
  return headMm(p, profile, kopf, logoMm, kompakt, bisher) + objektMm(p, l) + metaMm(p, l) + sumMm(teile, cut) + revKnappMm(l, nRev) + K.reserve;
}

// Die beiden Stufen mit gleicher Schnittstelle für planCover
function schaetzung(knapp, model, s, profile, kopf) {
  const l = model.projekt.listen[0];
  if (!knapp) {
    return { fixed: (nRev) => coverFixedMm(model, s, profile, nRev), rev: (n) => revBlockMm(l, n), dkHead: DK_HEAD_MM, dkRow: dkRowMm,
      noteHead: 5, noteLine: noteLineMm, more: 9, foot: FOOT_MM, strip: STRIP_MM };
  }
  const teile = sumTeile(model, s);
  return { fixed: (nRev, logoMm, kompakt, cut = null) => coverKnappMm(model, s, profile, kopf, nRev, logoMm, kompakt, false, cut, teile), rev: (n) => revKnappMm(l, n), teile,
    dkHead: K.dkHead, dkRow: dkRowKnapp, noteHead: K.noteHead, noteLine: noteLineKnapp, more: K.more, foot: kopf.fusszeile ? K.footK : K.foot, strip: stripMm(l) };
}

// Kopf wie bisher: A, Logo 18 mm, ohne Fusszeile – so drucken alle Profile ohne kopf (älter als Dezember 2026)
const kopfWieBisher = (kopf) => kopf.variante === 'A' && kopf.logoHoehe === LOGO_HOEHE.standard && !kopf.fusszeile;

// Inhalt nach dem Zusammenzug auf Deckblatt und Folgeseiten verteilen.
// Ergebnis: { cover: { dk: [...], note: [...] }, more: [{ dk: [...], note: [...], revs, sum }, …], revs, left, logoMm, footMm,
//   kompakt, revsWeg, knapp, sumCut, folgeFrei } – revs: Revisionen auf dem Deckblatt; revsWeg: sie stehen auf der ersten
//   Folgeseite (more[0].revs); left: geschätzt frei auf dem Deckblatt; folgeFrei: frei auf der letzten Folgeseite
const SUM_REST = 3; // so viele Zeilen des Zusammenzugs stehen mindestens mit dem Total auf der Folgeseite (nie eine allein)
// Kopf wie bisher (Profil ohne kopf): die vorsichtige Aufteilung wie bis Dezember 2026 – Aufteilung und Druck Byte für Byte
// gleich wie 83b16b9, solange jener Druck nicht überläuft (altPasst); sonst knapp. Jeder gewählte Kopf: knapp, mit Notbremse.
export function planCover(model, profile = {}, s = summarize(model.projekt.listen[0])) {
  const kopf = sanitizeKopf(profile && profile.kopf);
  if (!kopfWieBisher(kopf)) return planWith(model, profile, s, kopf, true);
  const alt = planWith(model, profile, s, kopf, false);
  return deckblattPasst(model, s, profile, kopf, alt) ? alt : planWith(model, profile, s, kopf, true);
}

// ---------- Kopf wie bisher: Druck wie bis 83b16b9, ausser er liefe dort über ----------
// Ob der alte Druck überläuft, sagt die knappe Rechnung ohne Reserve und Luft (sie rechnet nie zu tief): Deckblatt und seine
// Folgeseiten (hier), Matten- und Schneideskizzen-Seiten (matPasst). Das Logo ohne Inline-Stil wie bisher (kopfTeile bisher).
const ENG = { foot: 4.7, strip: 0.53 }; // gemessen: Fusszeile 4.7 mm, Kopfstreifen mit Abstand 0.535 mm weniger als stripMm
const deckblattMm = (model, s, profile, kopf, plan, bisher) => coverKnappMm(model, s, profile, kopf, plan.revs, plan.logoMm, plan.kompakt, bisher, plan.sumCut === undefined ? null : plan.sumCut) - K.reserve
  + dkKnappMm(plan.cover.dk) + noteKnappMm(plan.cover.note) + (plan.more.length ? K.more : 0);
const folgeseitenPassen = (l, plan) => plan.more.every((part) => stripMm(l) - ENG.strip + revKnappMm(l, part.revs) + dkKnappMm(part.dk) + noteKnappMm(part.note) <= PAGE_MM - ENG.foot);
function deckblattPasst(model, s, profile, kopf, plan, extraMm = 0) {
  return deckblattMm(model, s, profile, kopf, plan, !plan.knapp) + extraMm <= PAGE_MM - ENG.foot && folgeseitenPassen(model.projekt.listen[0], plan);
}

function planWith(model, profile, s, kopf, knapp) {
  const l = model.projekt.listen[0];
  const E = schaetzung(knapp, model, s, profile, kopf);
  const noteLines = lines(l.bemerkung);
  const noteMm = (list) => (list.length ? E.noteHead + list.reduce((sum, x, i) => sum + E.noteLine(x, i === 0), 0) : 0);
  const dkMm = (list) => (list.length ? E.dkHead + list.reduce((sum, z) => sum + E.dkRow(z), 0) : 0);
  const total = revRows(l).length;
  let revs = total;
  let logoMm = kopf.logoHoehe;
  let kompakt = false;
  let revsWeg = false;
  let sumCut = null;
  const roomAt = (h) => PAGE_MM - E.foot - E.fixed(revsWeg ? 0 : revs, h, kompakt, sumCut);
  const room = () => roomAt(logoMm);
  // Was nach dem festen Teil noch aufs Deckblatt soll (Distanzkörbe, Bemerkung). Platz für den Verweis «siehe Seite …» muss
  // bleiben, wenn etwas auf eine Folgeseite geht – knapp nur dann (K5-1): passt alles, braucht es keinen Verweis. Wie bis
  // 83b16b9 (nicht knapp) immer.
  const rest = dkMm(s.zubehoer) + noteMm(noteLines);
  const eng = (r = room()) => r < E.more && (!knapp || revsWeg || sumCut !== null || r < rest);
  // Der feste Teil des Deckblatts darf nie über die Seite laufen; reicht es nicht (sehr langer Projektverfasser und
  // Unternehmer, grosser Kopf), der Reihe nach: weniger Revisionen, (knapp) kleineres Logo (bis 10 mm), Kopfband kompakt
  // (Kopf C, danach das Logo nochmals), Revisionen auf die erste Folgeseite; passt auch dann der Zusammenzug nicht ganz
  // (Mattenliste mit sehr vielen Typen), steht auf dem Deckblatt nur sein Anfang und der Rest mit dem Total auf der
  // nächsten Seite (sumCut) – dort mindestens SUM_REST Zeilen, nie eine allein mit dem Total, ausser das kostet eine
  // Folgeseite (die Seite läuft dann mit Revisionen, DK oder Bemerkung über): dann 2, zuletzt 1 Zeile wie bisher. Beim
  // gewählten Kopf (K5-3): muss ohnehin geteilt werden, bleiben Logo und Kopfband so gross wie gewählt, wenn die Teilung
  // allein reicht, sonst werden sie nur so weit verkleinert, wie es dann noch nötig ist – ausser das kostet eine
  // Folgeseite mehr als die verkleinerte Fassung.
  let minRest = SUM_REST; // so viele Zeilen mindestens auf der letzten Seite des Zusammenzugs
  while (revs > 1 && eng()) revs -= 1;
  if (!knapp) return verteile();
  const revs0 = revs;
  const n = E.teile.zeilen.length;
  const maxCut = () => Math.max(1, n - minRest);
  const shrinkLogo = () => {
    if (!(profile && profile.logo) || !eng()) return;
    // nur so weit, wie es hilft: ist der Text höher als das Logo, bleibt es, wie es ist
    const best = roomAt(LOGO_HOEHE.min);
    while (logoMm > LOGO_HOEHE.min && eng(roomAt(logoMm)) && roomAt(logoMm) < best - 0.01) logoMm -= 1;
  };
  const verkleinern = () => {
    shrinkLogo();
    if (kopf.variante === 'C' && eng()) {
      kompakt = true;
      shrinkLogo();
    }
  };
  const teilen = () => {
    sumCut = maxCut();
    while (sumCut > 1 && eng()) sumCut -= 1;
  };
  const planen = () => {
    revs = revs0;
    logoMm = kopf.logoHoehe;
    kompakt = false;
    revsWeg = false;
    sumCut = null;
    verkleinern();
    if (total && eng()) revsWeg = true;
    if (!eng() || n < 2) return verteile();
    teilen();
    if (kopfWieBisher(kopf)) return verteile();
    const klein = verteile(); // Logo/Kopfband verkleinert, dann geteilt (wie bisher)
    logoMm = kopf.logoHoehe;
    kompakt = false;
    teilen();
    if (eng()) {
      // die Teilung allein reicht nicht: mit einer Zeile auf dem Deckblatt Logo/Kopfband so wenig wie nötig verkleinern,
      // dann wieder so viele Zeilen, wie Platz haben
      sumCut = 1;
      verkleinern();
      while (sumCut < maxCut()) {
        sumCut += 1;
        if (eng()) { sumCut -= 1; break; }
      }
    }
    const voll = verteile();
    // kostet das grössere Logo/Kopfband eine Folgeseite (die nächste Seite läuft dann mit Revisionen, DK oder Bemerkung
    // über), bleibt es bei der verkleinerten Fassung
    return voll.more.length > klein.more.length ? klein : voll;
  };
  let plan = planen();
  for (let r = SUM_REST - 1; plan.sumCut !== null && r >= 1; r -= 1) {
    minRest = r;
    const weniger = planen();
    if (weniger.more.length < plan.more.length) plan = weniger;
  }
  return plan;
  // Distanzkörbe, Bemerkung, Revisionen und Rest des Zusammenzugs auf Deckblatt und Folgeseiten verteilen (mit dem Stand
  // von revs, logoMm, kompakt, revsWeg und sumCut)
  function verteile() {
    const free = room();
    const base = { revs: revsWeg ? 0 : revs, logoMm, footMm: E.foot, kompakt, revsWeg, knapp, sumCut };
    if (!revsWeg && sumCut === null && dkMm(s.zubehoer) + noteMm(noteLines) <= free) return { cover: { dk: s.zubehoer, note: noteLines }, more: [], ...base, left: free - dkMm(s.zubehoer) - noteMm(noteLines) };
    // passt nicht: Distanzkörbe bleiben auf dem Deckblatt, wenn sie mit dem Verweis allein Platz haben, sonst alles auf Folgeseiten
    const keepDk = sumCut === null && s.zubehoer.length > 0 && dkMm(s.zubehoer) <= free - E.more;
    const pages = [];
    const empty = () => ({ dk: [], note: [], revs: 0 });
    let page = empty();
    let left = PAGE_MM - E.foot - E.strip;
    const next = () => { pages.push(page); page = empty(); left = PAGE_MM - E.foot - E.strip; };
    // Rest des Zusammenzugs: je Seite Titel «(Fortsetzung)» und Tabellenkopf, die letzte Zeile mit dem Fuss zusammen; auf der
    // letzten Seite mindestens minRest Zeilen (von der Seite davor nachgezogen)
    if (sumCut !== null) {
      const { kopf: titel, zeilen, fuss } = E.teile;
      const hoehe = (von, bis) => titel + zeilen.slice(von, bis).reduce((mm, x) => mm + x, 0) + (bis === zeilen.length ? fuss : 0);
      const teile = [];
      for (let i = sumCut; i < zeilen.length;) {
        const von = i;
        i += 1;
        while (i < zeilen.length && hoehe(von, i + 1) <= left) i += 1;
        teile.push({ von, bis: i });
      }
      const z = teile[teile.length - 1];
      const davor = teile[teile.length - 2];
      const fehlt = minRest - (z.bis - z.von);
      if (davor && fehlt > 0 && davor.bis - davor.von > fehlt) { davor.bis -= fehlt; z.von -= fehlt; }
      teile.forEach((t, i) => {
        page.sum = t;
        if (i < teile.length - 1) next();
        else left -= hoehe(t.von, t.bis);
      });
    }
    if (revsWeg) {
      if (page.sum && E.rev(REV_ON_COVER) > left) next();
      page.revs = REV_ON_COVER;
      left -= E.rev(REV_ON_COVER);
    }
    if (!keepDk) {
      for (const z of s.zubehoer) {
        if (E.dkRow(z) + (page.dk.length ? 0 : E.dkHead) > left && (page.dk.length || page.revs || page.sum)) next();
        left -= E.dkRow(z) + (page.dk.length ? 0 : E.dkHead);
        page.dk.push(z);
      }
    }
    for (const line of noteLines) {
      const first = !page.note.length;
      if (E.noteLine(line, first) + (first ? E.noteHead : 0) > left && (page.note.length || page.dk.length || page.revs || page.sum)) next();
      left -= E.noteLine(line, !page.note.length) + (page.note.length ? 0 : E.noteHead);
      page.note.push(line);
    }
    if (page.dk.length || page.note.length || page.revs || page.sum) pages.push(page);
    return { cover: { dk: keepDk ? s.zubehoer : [], note: [] }, more: pages, ...base, left: free - (keepDk ? dkMm(s.zubehoer) : 0) - E.more, folgeFrei: left };
  }
}

const dkTable = (list) => (list.length ? `<h3>Distanzkörbe (DK) und Zubehör <span>Länge 2.50 m, Bund à 10 Stück</span></h3>
    <table class="pp-dk"><thead><tr><th>Typ</th><th class="n">Stück</th><th class="n">Höhe [cm]</th><th class="n">Gesamtlänge [m]</th><th>Bemerkungen</th></tr></thead><tbody>${list.map((z) => `<tr><td>${esc(z.art)}</td><td class="n">${z.stk || ''}</td><td class="n">${z.hoehe ? fixed(z.hoehe / 10, z.hoehe % 10 ? 1 : 0) : ''}</td><td class="n">${z.laengeM !== null ? fixed(z.laengeM, 2) : ''}</td><td>${esc(z.bemerkung)}</td></tr>`).join('')}</tbody></table>` : '');
const noteBlock = (list, label = 'Bemerkung:') => (list.length ? `<p class="pp-note"><strong>${label}</strong> ${list.map(esc).join('<br>')}</p>` : '');
// eine Zeile (7.5 pt auf 169 mm neben «Seite x/n», mit den Arial-Breiten nachgerechnet): nicht länger machen
const FOOT_TEXT = 'SSHV-Richtlinie Betonstahlverarbeitung 2025: ohne Angabe Biegerolle d3 (RL 3.1.2) · abgew. Länge = Summe der Aussenmasse (RL 4.2.1)';
const listLabel = (l) => (l.art === 'matten' ? 'Mattenliste Nr.' : 'Betonstahlliste Nr.');
const strip = (l, pageNo, pages) => `<div class="pp-strip${stripLang(l) ? ' lang' : ''}"><div><span>STAHL</span><strong>${esc(l.sorte)}</strong></div><div><span>Plan Nr.</span><strong>${esc(l.planNr)}</strong></div><div><span>${listLabel(l)}</span><strong>${esc(l.listeNr)}</strong></div><div class="pp-page-no">${pageNo}/${pages}</div></div>`;

// Fusszeile: links der Hinweis zur Richtlinie (Deckblatt und seine Folgeseiten), rechts «Seite x/n». Mit «Fusszeile mit
// Kontakt» (Profil) darunter eine zweite Zeile: links Firma und Kontakt, rechts die Seitenzahl – auch auf den Positions-,
// Matten- und Schneideskizzen-Seiten, die sonst keine Fusszeile haben (dort nur diese Zeile). Firma und Kontakt nach der
// Breite gekürzt (kopf.js fussZeile), neben der breitesten Seitenzahl – so steht auf jeder Seite derselbe Text.
function footHtml(text, pageNo, pages, kopf) {
  if (!kopf || !kopf.fusszeile) return text ? `<div class="pp-foot"><span>${text}</span><span>Seite ${pageNo}/${pages}</span></div>` : '';
  return `<div class="pp-foot pp-foot-k">${text ? `<div class="pp-foot-rl">${text}</div>` : ''}<div class="pp-foot-line"><span class="pp-foot-kontakt">${esc(fussText(kopf, `Seite ${pages}/${pages}`))}</span><span>Seite ${pageNo}/${pages}</span></div></div>`;
}
// Platz der Fusszeile auf Seiten ohne Hinweis zur Richtlinie (Positionen, Matten, Schneideskizze): nur mit Kontakt
const listFootMm = (kopf) => (kopf.fusszeile ? FOOT_MM : 0);

// Logo im Kopf: höchstens logoMm hoch und je Variante höchstens LOGO_W_MM breit (nie vergrössert: eine kleine Datei
// bliebe im Druck unscharf). Kopf wie bisher (Profil ohne kopf, Druck wie bis 83b16b9) ohne Inline-Stil – genau wie bis
// Dezember 2026. Jeder gewählte Kopf (und ein alter Druck, der überliefe, knapp aufgeteilt) mit Inline-Stil; ein SVG nur mit viewBox (kopf.js nurVerhaeltnis) bekommt dazu die gerechnete Grösse:
// sonst zählt es für die Breite neben dem Text nicht mit (der Projektverfasser würde Wort für Wort umbrechen, im
// kompakten Kopfband verschwände das Logo).
function logoImg(profile, variante, logoMm, bisher = false) {
  if (!(profile && profile.logo)) return '';
  const box = logoMass(profile, variante, logoMm); // fester Rahmen, wenn die Masse sicher bekannt sind (K4-3)
  const size = box.fest ? `;width:${box.w}mm;height:${box.h}mm;flex:none` : '';
  const style = bisher && logoMm === LOGO_HOEHE.standard ? '' : ` style="max-height:${logoMm}mm;max-width:${LOGO_W_MM[variante]}mm${size}"`;
  return `<img class="pp-logo" src="${esc(profile.logo)}" alt=""${style}>`;
}

// Kopfband (Kopf C): Logo und Firmenname gross links, Kontakt klein rechtsbündig; ohne alles kein Band.
// kompakt (planCover, sehr volles Deckblatt): Firmenname und Kontakt je in einer Zeile, gekürzt mit «…»
function bandHtml(kopf, logo, kompakt = false) {
  const zeilen = kontaktZeilen(kopf.kontakt);
  const kontakt = kompakt && zeilen.length ? [zeilen.join(' · ')] : zeilen;
  if (!logo && !kopf.firma && !kontakt.length) return '';
  const [cls] = firmaStufe(kopf.firma);
  const firma = kopf.firma ? `<strong${cls ? ` class="${cls}"` : ''}>${esc(kopf.firma)}</strong>` : '';
  return `<div class="pp-band${kompakt ? ' pp-band-kompakt' : ''}">
    <div class="pp-band-firma">${logo}${firma}</div>${kontakt.length ? `
    <div class="pp-band-kontakt">${kontakt.map(esc).join('<br>')}</div>` : ''}
  </div>
  `;
}

// Kopf des Deckblatts (Stab- und Mattenliste gleich): Projektverfasser, Listen-/Plan-Nr., Objekt, Unternehmer,
// Datum/gez./gepr./rev., Stahlsorte, Revisionen. Variante aus dem Profil (kopf.js); logoMm aus planCover (kann bei
// sehr vollem Deckblatt kleiner sein als gewählt). revs: false → ohne Revisionstabelle (Vorschau im Profil, oder sie
// steht auf der Folgeseite); kompakt: Kopfband einzeilig.
// bisher: Druck wie bis 83b16b9 (planCover: Kopf wie bisher, nicht knapp aufgeteilt)
function coverHead(model, profile, nRev = REV_ON_COVER, logoMm = null, { revs = true, kompakt = false, bisher = false } = {}) {
  const p = model.projekt;
  const l = p.listen[0];
  const kopf = sanitizeKopf(profile && profile.kopf);
  const h = logoMm === null ? kopf.logoHoehe : logoMm;
  // lange Nr./Wörter: umbrechen statt über die Seite, mit Mindestbreiten (kopfBreiten; O-3, F1, Ä2-4, Ä3-1, N3)
  const kb = kopfBreiten(p, profile, kopf, h, bisher);
  const lang = { '': '', nr: ' lang', beide: ' lang lang-v' }[kb.art];
  const verfasser = `<div${kb.v && !kb.spalte ? ` style="min-width: ${kb.v}mm"` : ''}>${br(p.verfasser) || '<span class="pp-empty">Projektverfasser</span>'}</div>`;
  const st = kb.n ? ` style="min-width: ${kb.n}mm"` : '';
  const nr = `<div class="pp-nr"><span>${listLabel(l)}</span><strong${st}>${esc(l.listeNr || '')}</strong><span>Zu Plan Nr.</span><strong${st}>${esc(l.planNr || '')}</strong></div>`;
  let head;
  if (kopf.variante === 'B') {
    head = `<div class="pp-cover-head pp-kopf-b${lang}">
    <div class="pp-verfasser">${verfasser}</div>
    <div class="pp-kopf-r">${logoImg(profile, 'B', h)}${nr}</div>
  </div>`;
  } else if (kopf.variante === 'C') {
    head = `${bandHtml(kopf, logoImg(profile, 'C', h), kompakt)}<div class="pp-cover-head pp-kopf-c${lang}">
    <div class="pp-verfasser">${verfasser}</div>
    ${nr}
  </div>`;
  } else {
    head = `<div class="pp-cover-head${lang}">
    <div class="pp-verfasser"${kb.spalte ? ` style="min-width: ${kb.spalte}mm"` : ''}>${logoImg(profile, 'A', h, bisher)}${verfasser}</div>
    ${nr}
  </div>`;
  }
  return `${head}
  <div class="pp-object"><strong>${esc(p.objekt || '')}</strong>${l.bauteil ? `<br>${esc(l.bauteil)}` : ''}${p.adresse ? `<br>${esc(p.adresse)}` : ''}</div>
  <div class="pp-meta-row">
    <div class="pp-unternehmer"><span>Unternehmer</span>${br(p.unternehmer)}</div>
    <table class="pp-meta"><tr><th>Datum:</th><td>${esc(l.datum)}</td></tr><tr><th>gez.:</th><td>${esc(l.gez)}</td></tr><tr><th>gepr.:</th><td>${esc(l.gepr)}</td></tr><tr><th>rev.:</th><td>${esc(l.rev)}</td></tr>${l.liefertermin ? `<tr><th>Liefertermin:</th><td>${esc(l.liefertermin)}</td></tr>` : ''}</table>
    <div class="pp-sorte">${esc(l.sorte)}</div>
  </div>
  ${revs ? revTable(l, nRev) : ''}`;
}

// Aufteilung des Deckblatts der Liste (Stab- oder Mattenliste): das Profil sagt damit, ob Logo oder Kopfband auf diesem
// Deckblatt verkleinert sind (logoMm, kompakt) oder die Revisionen auf Seite 2 stehen (revsWeg)
export function deckblattPlan(model, profile = {}) {
  const l = model.projekt.listen[0];
  return l.art === 'matten' ? matCoverPlan(model, profile) : planCover(model, profile, summarize(l));
}

// Plan des Deckblatts und Seitenzahl des Drucks, ohne ihn zu zeichnen (K4-4): dieselbe Planung wie renderPrint
export function seitenPlan(model, profile = {}) {
  const l = model.projekt.listen[0];
  if (l.art === 'matten') {
    const { plan, pages, cutPages } = matLayoutFinal(model, profile);
    return { plan, pages: 1 + plan.more.length + pages.length + cutPages.length };
  }
  const plan = planCover(model, profile, summarize(l));
  return { plan, pages: 1 + plan.more.length + (l.positionen.length ? paginate(l.positionen).length : 0) };
}
// Vorschau im Profil: derselbe Kopf wie auf dem Deckblatt (coverHead) und dieselbe Fusszeile wie auf Seite 1, dazwischen
// eine Lücke statt des Zusammenzugs. sp: seitenPlan, wenn schon gerechnet (Plan und Seitenzahl für «Seite 1/n»)
export function kopfVorschau(model, profile = {}, sp = seitenPlan(model, profile)) {
  const l = model.projekt.listen[0];
  const kopf = sanitizeKopf(profile && profile.kopf);
  const mat = l.art === 'matten';
  const { plan } = sp;
  const n = sp.pages || 1;
  return `<div class="pp-vorschau">
  ${coverHead(model, profile, 0, plan.logoMm, { revs: false, kompakt: plan.kompakt, bisher: !plan.knapp })}
  <h2>${mat ? 'Zusammenfassung der Mattenliste' : 'Zusammenfassung der Betonstahlliste'}</h2>
  <div class="pp-vorschau-luecke"></div>
  ${footHtml(mat ? FOOT_TEXT_MAT : FOOT_TEXT, 1, n, kopf)}
</div>`;
}

// Bewehrungsgehalt unter dem Gesamttotal (nur mit Betonvolumen in der Liste); cols = Spalten der Tabelle (7 Stäbe, 5 Matten)
function gehaltRow(l, kg, cols) {
  const g = listeGehalt(l, kg);
  if (g.kgm3 === null) return '';
  return cols === 7
    ? `<tr class="pp-gehalt"><td colspan="2">Betonvolumen</td><td class="n">${fixed(g.m3, 2)} m³</td><td></td><td colspan="2">Bewehrungsgehalt</td><td class="n">${kgm3Text(g.kgm3)}</td></tr>`
    : `<tr class="pp-gehalt"><td colspan="2">Betonvolumen</td><td class="c">${fixed(g.m3, 2)} m³</td><td>Bewehrungsgehalt</td><td class="n">${kgm3Text(g.kgm3)}</td></tr>`;
}

// Zusammenzug als Tabelle in Teilen (K4-2): auf dem Deckblatt alle Zeilen mit Fuss, oder (plan.sumCut) nur die ersten; der
// Rest steht auf der Folgeseite (coverMorePage) mit «(Fortsetzung)», gleichem Tabellenkopf und dem Fuss am Schluss
function stabSumTabelle(model, s) {
  const l = model.projekt.listen[0];
  const used = new Set([...s.fix.map((r) => r.ds), ...s.bearb.map((r) => r.ds)]);
  const dias = [...DIAMETERS, ...[...used].filter((d) => !DIAMETERS.includes(d))].sort((a, b) => a - b);
  const rows = dias.map((ds) => {
    const f = s.fix.find((r) => r.ds === ds);
    const b = s.bearb.find((r) => r.ds === ds);
    return `<tr><td>${ds}</td><td class="n">${f ? fixed(f.m, 2) : ''}</td><td class="n">${f ? fixed(f.kg, 2) : ''}</td><td class="n kgm">${fixed(kgPerM(ds), 3)}</td><td>${ds}</td><td class="n">${b ? fixed(b.m, 2) : ''}</td><td class="n">${b ? fixed(b.kg, 2) : ''}</td></tr>`;
  });
  return {
    titel: 'Zusammenfassung der Betonstahlliste',
    kopf: `<table class="pp-sum">
    <colgroup><col style="width:14mm"><col><col><col style="width:22mm"><col style="width:14mm"><col><col></colgroup>
    <thead><tr><th colspan="3">Fix- und Lagerlängen</th><th>Meter-<br>gewicht</th><th colspan="3">Bearbeitet</th></tr>
    <tr><th>Ø mm</th><th class="n">Länge [m]</th><th class="n">Gewicht [kg]</th><th class="n">[kg/m]</th><th>Ø mm</th><th class="n">Länge [m]</th><th class="n">Gewicht [kg]</th></tr></thead>`,
    rows,
    leer: '',
    fuss: `<tfoot><tr><td colspan="2">Total Fix- und Lagerlängen</td><td class="n">${fixed(s.totalFixKg, 2)} kg</td><td></td><td colspan="2">Total bearbeitet</td><td class="n">${fixed(s.totalBearbKg, 2)} kg</td></tr>
    <tr><td colspan="2">Anzahl Positionen</td><td class="n">${s.anzahl}</td><td></td><td colspan="2">Gesamttotal</td><td class="n strong">${fixed(s.totalKg, 2)} kg</td></tr>${gehaltRow(l, s.totalKg, 7)}</tfoot>`,
  };
}
function matSumTabelle(model, s) {
  const l = model.projekt.listen[0];
  const rows = s.lager.map((r) => `<tr><td>${esc(r.typ)}</td><td class="n">${r.stk}</td><td class="c">${r.zuschnitt ? r.zuschnitt : ''}</td><td class="n">${fixed(r.m2, 2)}</td><td class="n">${fixed(r.kg, 2)}</td></tr>`);
  if (s.liste.stk) rows.push(`<tr><td>Listenmatten</td><td class="n">${s.liste.stk}</td><td></td><td class="n">${fixed(s.liste.m2, 2)}</td><td class="n">${fixed(s.liste.kg, 2)}</td></tr>`);
  return {
    titel: 'Zusammenfassung der Mattenliste',
    kopf: `<table class="pp-matsum">
    <thead><tr><th>Typ</th><th class="n">Stück</th><th class="c">davon Zuschnitt</th><th class="n">Fläche [m²]</th><th class="n">Gewicht [kg]</th></tr></thead>`,
    rows,
    leer: '<tr><td colspan="5">–</td></tr>',
    fuss: `<tfoot><tr><td colspan="4">Total Lagermatten</td><td class="n">${fixed(s.lagerKg, 2)} kg</td></tr>${s.liste.stk ? `<tr><td colspan="4">Total Listenmatten</td><td class="n">${fixed(s.listeKg, 2)} kg</td></tr>` : ''}
    <tr><td colspan="2">Anzahl Positionen</td><td class="c">${s.anzahl}</td><td>Gesamttotal</td><td class="n strong">${fixed(s.totalKg, 2)} kg</td></tr>${gehaltRow(l, s.totalKg, 5)}</tfoot>`,
  };
}
// Zeilen von bis (ohne bis) mit Titel und Tabellenkopf; der Fuss nur mit der letzten Zeile
function sumHtml(t, von = 0, bis = t.rows.length, fortsetzung = false) {
  const fuss = bis >= t.rows.length ? `
    ${t.fuss}` : '';
  return `<h2>${t.titel}${fortsetzung ? ' (Fortsetzung)' : ''}</h2>
  ${t.kopf}
    <tbody>${t.rows.slice(von, bis).join('') || t.leer}</tbody>${fuss}
  </table>`;
}
const sumBis = (plan, t) => (plan.sumCut === null || plan.sumCut === undefined ? t.rows.length : plan.sumCut);
// Verweis unten auf dem Deckblatt: was auf den Folgeseiten steht
const verschoben = (plan, l, dk) => [plan.sumCut !== null && plan.sumCut !== undefined ? 'Fortsetzung der Zusammenfassung' : '', plan.revsWeg ? 'Revisionen' : '',
  dk && !plan.cover.dk.length ? 'Distanzkörbe' : '', lines(l.bemerkung).length && !plan.cover.note.length ? 'Bemerkung' : ''].filter(Boolean);

function cover(model, profile, s, plan, pageNo, pages, kopf = sanitizeKopf(profile && profile.kopf), t = stabSumTabelle(model, s)) {
  const p = model.projekt;
  const l = p.listen[0];
  const moved = verschoben(plan, l, s.zubehoer.length > 0);
  const pagesMore = plan.more.length > 1 ? `${pageNo + 1}–${pageNo + plan.more.length}` : `${pageNo + 1}`;
  const more = plan.more.length ? `<p class="pp-note pp-more">${aufzaehlung(moved)}: siehe Seite ${pagesMore}</p>` : '';
  return `<section class="pp-page pp-cover">
  ${coverHead(model, profile, plan.revs, plan.logoMm, { revs: !plan.revsWeg, kompakt: plan.kompakt, bisher: !plan.knapp })}
  ${sumHtml(t, 0, sumBis(plan, t))}
  ${dkTable(plan.cover.dk)}
  ${noteBlock(plan.cover.note)}
  ${more}
  ${footHtml(FOOT_TEXT, pageNo, pages, kopf)}
</section>`;
}

// «Distanzkörbe und Bemerkung», «Revisionen, Distanzkörbe und Bemerkung»
const aufzaehlung = (list) => (list.length > 2 ? `${list.slice(0, -1).join(', ')} und ${list[list.length - 1]}` : list.join(' und '));

// Folgeseite des Deckblatts: Revisionen, Distanzkörbe und Bemerkung, die auf Seite 1 keinen Platz mehr hatten; tail: die
// ersten Matten unter der Fortsetzung des Zusammenzugs (Mattenliste)
function coverMorePage(model, part, continued, pageNo, pages, kopf = null, t = null, tail = '') {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-cover-more">
  ${strip(l, pageNo, pages)}
  ${part.sum && t ? sumHtml(t, part.sum.von, part.sum.bis, true) : ''}${part.revs ? revTable(l, part.revs) : ''}${dkTable(part.dk)}
  ${noteBlock(part.note, continued ? 'Bemerkung (Fortsetzung):' : 'Bemerkung:')}${tail ? `
  ${tail}` : ''}
  ${footHtml(l.art === 'matten' ? FOOT_TEXT_MAT : FOOT_TEXT, pageNo, pages, kopf)}
</section>`;
}

// Biegerolle ≠ d3 in die Bemerkung (die Richtlinie verlangt die Rolle an der Form); «Ø 120 mm» und «Biegung 2» brechen
// nicht zwischen Zahl und Zeichen um (geschützte Leerzeichen)
const rollPlain = (p) => {
  const t = rollText(p).replace(/(Ø|Biegung) (\d)/g, '$1\u00a0$2').replace(/(\d) mm/g, '$1\u00a0mm');
  return t ? `${t.includes(';') ? 'Biegerollen' : 'Biegerolle'} ${t}` : '';
};

// Längen in den 16-mm-Spalten «abgew. Länge» und «Totallänge»: bis 7 Zeichen («1234.56») in der Grundschrift, länger
// kleiner, damit die Zahl in der Zelle bleibt und Luft zur Linie hat – «12000.00» stand an der Linie, «108000.00» darüber
// (AO-5; 99 999 Stk. × bis 600 m gibt höchstens 11 Zeichen). Spaltenbreite und Zeilenhöhe bleiben.
const lenTd = (v) => {
  const t = fixed(v, 2);
  return `<td class="n${t.length >= 8 ? ` n${Math.min(t.length, 11)}` : ''}">${t}</td>`;
};

function positionsPage(model, items, pageNo, pages, marks = new Map(), kopf = null) {
  const l = model.projekt.listen[0];
  const rows = items.map((p) => {
    const f = positionFigures(p);
    const mark = marks.get(p.id);
    const roll = rollPlain(p);
    return `<tr><td class="c strong">${p.pos}${mark ? revMarkSvg(mark, { size: 4.2, unit: 'mm', color: '#000' }) : ''}</td><td class="c">${p.stk}</td><td class="c">${p.ds}</td>${lenTd(f.lengthM)}${lenTd(f.totalM)}<td class="pp-form">${compactSvg(p.form.schenkel, p.ds, p.rolle, { width: 380, height: 110, fontSize: 15, fixedSize: false, rollLabel: false })}</td><td class="pp-bem"><div${posBemClass(roll, p.bemerkung)}>${esc(roll)}${roll && p.bemerkung ? '<br>' : ''}${esc(p.bemerkung)}</div></td></tr>`;
  }).join('');
  return `<section class="pp-page pp-list">
  ${strip(l, pageNo, pages)}
  <table class="pp-pos">
    <thead><tr><th>Position</th><th>Stk.</th><th>Ø<br>mm</th><th class="n">abgew.<br>Länge m</th><th class="n">Total-<br>länge m</th><th>Form (Aussenmasse in cm, Winkel in °)</th><th>Bemerkungen</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>${kopf && kopf.fusszeile ? `
  ${footHtml('', pageNo, pages, kopf)}` : ''}
</section>`;
}

// ---------- Mattenliste ----------
const FOOT_TEXT_MAT = 'SSHV-Richtlinie 2025: Mattenliste (RL 4.2.3) · Länge und Breite in m · Lagermatten-Gewicht nach Händlerliste, Zuschnitt nach Fläche';
export const MAT_ROWS_PER_PAGE = 10;

// Höhen der Mattentabelle (print.css .pp-mat). Bis 83b16b9 fest (Kopf wie bisher, solange das nirgends überläuft): Zeile
// 23.5 mm. Sonst jede Zeile aus ihrem Inhalt (matRowMm) – eine gebogene Matte mit langem eigenem Typnamen ist bis 32 mm hoch.
const MAT_TITLE_MM = 9; // Überschrift «Matten» auf dem Deckblatt (bisher)
const MAT_HEAD_MM = 11; // Tabellenkopf zweizeilig
const MAT_ROW_MM = 23.5; // Zeile und Linien (bisher)
const matTableMmAlt = (n) => MAT_HEAD_MM + n * MAT_ROW_MM;
// Zelle mindestens 22.5 mm hoch (mit Innenabstand und Linie); Typ 9.5 pt in der 28-mm-Spalte, darunter «Zuschnitt» und
// «gebogen (…)» in 7.5 pt (jede Zeile so hoch wie eine mit 9.5 pt), Listenmatte mit zwei Zeilen Stäben; Bemerkung höchstens
// 21 mm (print.css), gerechnet in der schmalen Spalte (30 mm, mit gebogenen Matten). Gemessen: Zelle = Zeilen × 4.36 + 1.86 mm,
// Tabellenkopf mit Linien 9.91 mm; Überschrift «Matten» mit Abständen 9.26 mm, nach der Bemerkung 10.44 mm.
const MAT = { zeile: 22.5, rand: 1.9, typW: 24.6, bemW: 26.5, kopf: 9.92, titel: 9.27, titelNachBemerkung: 10.45 };
const matTitelMm = (plan) => (plan.cover.note.length ? MAT.titelNachBemerkung : MAT.titel);
export function matRowMm(m) {
  const typZeilen = (text, pt) => zeilen(text, MAT.typW, pt);
  let typ = m.art === 'liste' ? typZeilen('Listenmatte', 9.5) + typZeilen(`Ø ${m.laengs.ds}/${m.laengs.e} längs`, 7.5) + typZeilen(`Ø ${m.quer.ds}/${m.quer.e} quer`, 7.5)
    : typZeilen(m.typ || 'Lagermatte', 9.5) + (matteFigures(m).cut ? typZeilen('Zuschnitt', 7.5) : 0);
  if (m.biegung) typ += typZeilen(`gebogen (${BIEGE_STAB[m.biegung.stab]})`, 7.5);
  const bem = String(m.bemerkung || '');
  const [pt, lh] = bem.length > 140 ? [6.4, 1.15] : bem.length > 90 ? [7.4, 1.18] : [8.5, 1.3];
  const bemMm = bem ? Math.min(21, textZeilen(bem, MAT.bemW, pt) * pt * lh * PT_MM) : 0;
  return Math.max(MAT.zeile, typ * K.line95 + MAT.rand, bemMm + MAT.rand);
}
const matTableMm = (items) => MAT.kopf + items.reduce((sum, m) => sum + matRowMm(m), 0);
// Matten auf Seiten: höchstens 10 je Seite und nie höher als budget (Tabellenkopf und Zeilen)
function matSeiten(mats, budget) {
  const pages = [];
  let page = [];
  let used = MAT.kopf;
  for (const m of mats) {
    const h = matRowMm(m);
    if (page.length && (page.length >= MAT_ROWS_PER_PAGE || used + h > budget)) { pages.push(page); page = []; used = MAT.kopf; }
    page.push(m);
    used += h;
  }
  if (page.length) pages.push(page);
  return pages;
}

function matCover(model, profile, s, plan, pageNo, pages, tail = '', kopf = sanitizeKopf(profile && profile.kopf), t = matSumTabelle(model, s)) {
  const l = model.projekt.listen[0];
  const moved = verschoben(plan, l, plan.zubehoer);
  const pagesMore = plan.more.length > 1 ? `${pageNo + 1}–${pageNo + plan.more.length}` : `${pageNo + 1}`;
  const more = plan.more.length ? `<p class="pp-note pp-more">${aufzaehlung(moved)}: siehe Seite ${pagesMore}</p>` : '';
  return `<section class="pp-page pp-cover">
  ${coverHead(model, profile, plan.revs, plan.logoMm, { revs: !plan.revsWeg, kompakt: plan.kompakt, bisher: !plan.knapp })}
  ${sumHtml(t, 0, sumBis(plan, t))}
  ${dkTable(plan.cover.dk)}
  ${noteBlock(plan.cover.note)}
  ${more}
  ${tail}
  ${footHtml(FOOT_TEXT_MAT, pageNo, pages, kopf)}
</section>`;
}

function matTable(items, marks = new Map()) {
  const flat = !items.some((m) => m.biegung); // Bemerkung 41 statt 30 mm breit (print.css .pp-flat)
  const rows = items.map((m) => {
    const f = matteFigures(m);
    const mark = marks.get(m.id);
    const typ = m.art === 'liste' ? `Listenmatte<br><small>Ø ${m.laengs.ds}/${m.laengs.e} längs<br>Ø ${m.quer.ds}/${m.quer.e} quer</small>` : `${esc(m.typ || 'Lagermatte')}${f.cut ? '<br><small>Zuschnitt</small>' : ''}`;
    const bent = m.biegung ? `<br><small>gebogen (${BIEGE_STAB[m.biegung.stab]})</small>` : '';
    return `<tr><td class="c strong">${m.pos}${mark ? revMarkSvg(mark, { size: 4.2, unit: 'mm', color: '#000' }) : ''}</td><td class="c">${m.stk}</td><td>${typ}${bent}</td><td class="n">${mMass(m.L)}</td><td class="n">${mMass(m.B)}</td><td class="n">${fixed(f.kgTotal, 2)}<br><small>${fixed(f.kgStk, 2)} kg/Stk.</small></td><td class="pp-form">${m.biegung ? biegeProfilSvg(m, { width: 240, height: 160, fontSize: 17 }) : matteSvg(m, { width: 300, height: 80, small: true, fixedSize: false })}</td><td class="pp-bem"><div${posBemClass('', m.bemerkung, flat ? 37.4 : 26.4)}>${esc(m.bemerkung)}</div></td></tr>`;
  }).join('');
  return `<table class="pp-mat${items.some((m) => m.biegung) ? '' : ' pp-flat'}">
    <thead><tr><th>Position</th><th>Stk.</th><th>Typ</th><th class="n">Länge<br>m</th><th class="n">Breite<br>m</th><th class="n">Gewicht<br>kg</th><th>${items.some((m) => m.biegung) ? 'Skizze (Längsstäbe waagrecht) bzw. Biegeform (cm)' : 'Skizze (Längsstäbe waagrecht)'}</th><th>Bemerkungen</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function matPage(model, items, pageNo, pages, marks = new Map(), tail = '', kopf = null) {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-list">
  ${strip(l, pageNo, pages)}
  ${matTable(items, marks)}
  ${tail}${kopf && kopf.fusszeile ? `
  ${footHtml('', pageNo, pages, kopf)}` : ''}
</section>`;
}

// ---------- Schneideskizze der Lagermatten-Zuschnitte (matten-schnitt.js) ----------
// Je Mattentyp ein Kopf, darunter die Schnittbilder zu zweit nebeneinander. Umbruch nach Höhe in mm: die Höhe einer
// Zeichnung folgt aus dem Seitenverhältnis des SVG bei CUT_COL_MM Breite; ein Typkopf bleibt nie allein unten stehen.
const CUT_SVG_W = 340; // SVG-Breite für den Druck: Schrift 10 px ≈ 7.6 pt bei 91 mm
const CUT_COL_MM = 91; // (188 mm − 6 mm Abstand) / 2
const CUT_TITLE_MM = 7 + 5; // Überschrift und Legende
const CUT_HEAD_MM = 11; // Typ und Kennzahlen
// knapp (gewählter Kopf und Prüfung, ob der alte Druck passt): gemessen 11.935 / 10.935 mm
const CUT_TITLE_KNAPP = 11.94;
const CUT_HEAD_KNAPP = 10.94;
const CUT_GAP_MM = 3;
const CUT_GAP_TOP_MM = 6; // Abstand zur Mattentabelle, wenn die Skizze auf derselben Seite beginnt
const CUT_CAP_LINE_MM = 3.6; // Bildtext 8 pt (bisher: je angefangene 52 Zeichen eine Zeile)
const CUT_CAP_CHARS = 52;
// sicher (knapp): Zeilen des Bildtexts aus den Arial-Breiten (8 pt, Zeilenabstand 1.3, ganz fett gerechnet) in der Spalte,
// dazu 0.6 mm Abstand über dem Bildtext (print.css .pp-cut-fig figcaption) – gemessen je Bildzeile 0.66 mm mehr als bisher
const CUT_CAP_ZEILE = 8 * 1.3 * PT_MM;
const capSicher = (t) => zeilen(`${t.welche}: ${t.teile}`, CUT_COL_MM, 8, true) * CUT_CAP_ZEILE + 0.6;
const CUT_FIG_MAX_MM = 120; // = print.css .pp-cut-fig svg max-height
const svgRatio = (svg) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); return m ? Number(m[2]) / Number(m[1]) : 0.5; };

// Hinweis «grösser als die ganze Matte» oben auf der ersten Seite: bisher je angefangene 110 Zeichen eine Zeile; sicher
// (knapp) aus den Arial-Breiten: 8.5 pt, Zeilenabstand 1.3, Rahmen und Innenabstand 2.6 mm, Abstand darunter 2 mm (gemessen
// einzeilig 8.41 mm, bisher 7.4 gerechnet)
const cutWarnText = (cut) => `${cut.passtNicht.map((p) => `Pos. ${p.pos}`).join(', ')}: Zuschnitt grösser als die ganze Matte – nicht im Plan.`;
const cutWarnMm = (cut, knapp = false) => {
  if (!cut.passtNicht.length) return 0;
  const bisher = 3 + Math.ceil((cut.passtNicht.length * 9 + 60) / 110) * LINE_MM;
  return knapp ? 4.6 + zeilen(cutWarnText(cut), 188 - 4.6, 8.5) * 8.5 * 1.3 * PT_MM : bisher;
};
// Höhe eines Teils der Schneideskizze, sicher gerechnet (Überschrift mit Legende, Hinweis, Typköpfe, Bildzeilen); unter der
// letzten Bildzeile zählt ihr Abstand nicht mehr
const cutTeilMm = (items, warnMm) => CUT_TITLE_KNAPP + warnMm + items.reduce((sum, it) => sum + (it.kind === 'head' ? CUT_HEAD_KNAPP : Math.max(...it.figs.map((f) => f.sicher))), 0)
  - (items.length && items[items.length - 1].kind === 'row' ? CUT_GAP_MM : 0);

// startMm: freie Höhe unten auf der letzten Mattenseite – die Skizze beginnt dort, wenn der erste Typ mit seiner
// ersten Bildzeile Platz hat; sonst bleibt die erste Seite leer ([]) und die Skizze beginnt auf einer neuen Seite.
// footMm: Fusszeile der eigenen Seiten (nur mit «Fusszeile mit Kontakt»; startMm ist schon ohne sie gerechnet);
// stripMm: Kopfstreifen der eigenen Seiten (bei gewähltem Kopf aus der Länge der Nr., print.js stripMm).
// knapp: Bildzeilen sicher gerechnet (capSicher); sonst wie bis 83b16b9. Jedes Bild trägt beide Höhen (mm, sicher).
export function planCutPages(cut, startMm = null, footMm = 0, stripMm = STRIP_MM, knapp = false) {
  const pages = [];
  let page = [];
  const shared = startMm !== null;
  const warnMm = cutWarnMm(cut, knapp);
  const titleMm = knapp ? CUT_TITLE_KNAPP : CUT_TITLE_MM;
  const headMm = knapp ? CUT_HEAD_KNAPP : CUT_HEAD_MM;
  let left = (shared ? startMm - CUT_GAP_TOP_MM : PAGE_MM - stripMm - footMm) - titleMm - warnMm;
  const next = () => {
    const carry = shared && !pages.length && !page.length; // Hinweis zieht mit auf die neue Seite
    pages.push(page);
    page = [];
    left = PAGE_MM - stripMm - footMm - titleMm - (carry ? warnMm : 0);
  };
  let n = 0;
  for (const g of cut.gruppen) {
    const figs = g.bilder.map((b) => {
      const svg = schnittSvg(g, b, { width: CUT_SVG_W, id: `pcut${n++}` });
      const t = bildText(b);
      const capMm = Math.max(1, Math.ceil((t.welche.length + 2 + t.teile.length) / CUT_CAP_CHARS)) * CUT_CAP_LINE_MM;
      const bild = Math.min(CUT_FIG_MAX_MM, CUT_COL_MM * svgRatio(svg));
      const sicher = bild + Math.max(capMm, capSicher(t)) + CUT_GAP_MM;
      return { svg, t, mm: knapp ? sicher : bild + capMm + CUT_GAP_MM, sicher };
    });
    const rows = [];
    for (let i = 0; i < figs.length; i += 2) rows.push(figs.slice(i, i + 2));
    const head = (cont) => ({ kind: 'head', g, cont });
    // Kopf nur mit der ersten Zeile zusammen
    const firstMm = headMm + (rows.length ? Math.max(...rows[0].map((f) => f.mm)) : 0);
    if ((page.length || (shared && !pages.length)) && firstMm > left) next();
    page.push(head(false));
    left -= headMm;
    for (const row of rows) {
      const mm = Math.max(...row.map((f) => f.mm));
      if (mm > left && page.length > 1) { next(); page.push(head(true)); left -= headMm; }
      page.push({ kind: 'row', figs: row });
      left -= mm;
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

function cutHead(g, cont) {
  const facts = g.zuViele
    ? `${g.stueck} Zuschnitte – zu viele für eine Skizze (mehr als ${MAX_TEILE})`
    : `${g.matten} ${g.matten === 1 ? 'Matte' : 'Matten'} für ${g.stueck} ${g.stueck === 1 ? 'Zuschnitt' : 'Zuschnitte'}${g.ganz ? ` · dazu ${g.ganz} ganze` : ''} · Reste ${fixed(g.verschnittM2, 2)} m² · ${fixed(g.verschnittKg, 1)} kg (${fixed(g.verschnittPct, 0)} %)`;
  const fmt = `${fixed(g.FL / 10, g.FL % 10 ? 1 : 0)} × ${fixed(g.FB / 10, g.FB % 10 ? 1 : 0)} cm`;
  return `<div class="pp-cut-head"><strong>${esc(g.typ)}</strong> <span>Format ${fmt}${cont ? ' · Fortsetzung' : ''}</span><div>${esc(facts)}</div></div>`;
}

function cutBody(items, passtNicht) {
  const body = items.map((it) => (it.kind === 'head' ? cutHead(it.g, it.cont)
    : `<div class="pp-cut-row">${it.figs.map((f) => `<figure class="pp-cut-fig">${f.svg}<figcaption><b>${esc(f.t.welche)}</b>: ${esc(f.t.teile)}</figcaption></figure>`).join('')}</div>`)).join('');
  const warn = passtNicht && passtNicht.length ? `<p class="pp-cut-warn">${passtNicht.map((p) => `Pos. ${esc(p.pos)}`).join(', ')}: Zuschnitt grösser als die ganze Matte – nicht im Plan.</p>` : '';
  return `<h2>Schneideskizze Lagermatten</h2>
  <p class="pp-cut-legend">Vorschlag: nur durchgehende Schnitte, ohne Schnittbreite · Masse in cm wie gezeichnet, Länge waagrecht · ↻ quer eingelegt · Reste schraffiert</p>
  ${warn}${body}`;
}

function cutPage(model, items, passtNicht, pageNo, pages, kopf = null) {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-list pp-cut">
  ${strip(l, pageNo, pages)}
  ${cutBody(items, passtNicht)}${kopf && kopf.fusszeile ? `
  ${footHtml('', pageNo, pages, kopf)}` : ''}
</section>`;
}

// Aufteilung der Mattenliste: Deckblatt (wie bei der Stabliste, Zusammenzug je Typ), Matten aufs Deckblatt oder auf eigene
// Seiten, Schneideskizze darunter oder auf eigenen Seiten. knapp: Höhen aus dem Inhalt (Zeilen der Matten, Kopfstreifen,
// Fusszeile); sonst (Kopf wie bisher) genau wie bis 83b16b9 mit festen Höhen.
function matLayout(model, profile, s, kopf, knapp) {
  const l = model.projekt.listen[0];
  const zubehoer = summarizeAccessories(l.zubehoer);
  const matRows = s.lager.length + (s.liste.stk ? 1 : 0);
  const matTypen = [...s.lager.map((r) => r.typ), ...(s.liste.stk ? ['Listenmatten'] : [])];
  const sum = { fix: [], bearb: [], zubehoer, matRows, matTypen, matFoot: s.liste.stk ? 3 : 2 };
  const plan = { ...planWith(model, profile, sum, kopf, knapp), zubehoer: zubehoer.length > 0 };
  const stripH = knapp ? stripMm(l) : STRIP_MM; // Kopf wie bisher: fest wie bis Dezember 2026
  const footL = listFootMm(kopf);
  // kurze Liste: Matten aufs Deckblatt (unter Zusammenzug, Distanzkörbe und Bemerkung), sonst eigene Seiten
  const matsMm = knapp ? matTitelMm(plan) + matTableMm(l.matten) : MAT_TITLE_MM + matTableMmAlt(l.matten.length);
  const onCover = l.matten.length > 0 && !plan.more.length && matsMm <= plan.left;
  // geteilter Zusammenzug (K5-1): steht auf der letzten Folgeseite nur seine Fortsetzung, beginnen die Matten gleich darunter
  // (Überschrift «Matten» direkt nach der Tabelle wie auf dem Deckblatt), so viele wie Platz haben (höchstens 10)
  const letzte = plan.more[plan.more.length - 1];
  const folgeMatten = [];
  if (knapp && !onCover && letzte && letzte.sum && !letzte.revs && !letzte.dk.length && !letzte.note.length) {
    let used = MAT.titel + MAT.kopf;
    for (const m of l.matten) {
      const h = matRowMm(m);
      if (folgeMatten.length >= MAT_ROWS_PER_PAGE || used + h > plan.folgeFrei) break;
      folgeMatten.push(m);
      used += h;
    }
  }
  const rest = l.matten.slice(folgeMatten.length);
  const pages = !rest.length || onCover ? [] // nur Zubehör: keine leere Seite
    : knapp ? matSeiten(rest, PAGE_MM - stripH - footL - K.luft) : paginate(rest, MAT_ROWS_PER_PAGE);
  // Platz unten auf der Seite, wo die Matten enden: dort beginnt die Schneideskizze, wenn ihr erster Typ Platz hat
  const lastTable = (items) => (knapp ? matTableMm(items) : matTableMmAlt(items.length));
  const lastMm = onCover ? plan.left - matsMm : pages.length ? PAGE_MM - stripH - footL - RESERVE_MM - lastTable(pages[pages.length - 1])
    : folgeMatten.length ? plan.folgeFrei - K.reserve - MAT.titel - matTableMm(folgeMatten) : null;
  const cut = schnittPlan(l);
  let cutPages = [];
  let cutShared = null;
  if (cut.gruppen.length) {
    const startMm = lastMm !== null && lastMm >= 60 ? lastMm : null;
    cutPages = planCutPages(cut, startMm, footL, stripH, knapp);
    if (startMm !== null) {
      const first = cutPages.shift();
      if (first.length) cutShared = first;
    }
  } else if (cut.passtNicht.length) cutPages = [[]];
  return { plan, sum, onCover, folgeMatten, pages, cut, cutPages, cutShared, knapp };
}

// Kopf wie bisher: läuft der Druck wie bis 83b16b9 nirgends über (knapp ohne Reserve gerechnet)? Deckblatt mit Matten und
// Schneideskizze darunter, jede Mattenseite und jede Seite der Schneideskizze (ohne Fusszeile, Kopfstreifen so hoch, wie er
// wirklich wird), Folgeseiten des Deckblatts
function matPasst(model, profile, kopf, L) {
  const l = model.projekt.listen[0];
  const streifen = stripMm(l) - ENG.strip;
  const warn = cutWarnMm(L.cut, true);
  const cutMm = L.cutShared ? CUT_GAP_TOP_MM + cutTeilMm(L.cutShared, warn) : 0;
  const extra = L.onCover ? matTitelMm(L.plan) + matTableMm(l.matten) + cutMm : 0;
  if (!deckblattPasst(model, L.sum, profile, kopf, L.plan, extra)) return false;
  if (!L.pages.every((items, i) => streifen + matTableMm(items) + (i === L.pages.length - 1 ? cutMm : 0) <= PAGE_MM)) return false;
  // der Hinweis steht auf der ersten eigenen Seite der Schneideskizze, wenn sie nicht unter den Matten beginnt
  return L.cutPages.every((items, i) => streifen + cutTeilMm(items, i === 0 && !L.cutShared ? warn : 0) <= PAGE_MM);
}

function matLayoutFinal(model, profile, s = summarizeMatten(model.projekt.listen[0])) {
  const kopf = sanitizeKopf(profile && profile.kopf);
  if (!kopfWieBisher(kopf)) return matLayout(model, profile, s, kopf, true);
  const alt = matLayout(model, profile, s, kopf, false);
  return matPasst(model, profile, kopf, alt) ? alt : matLayout(model, profile, s, kopf, true);
}
const matCoverPlan = (model, profile) => matLayoutFinal(model, profile).plan;

function renderMattenPrint(model, profile) {
  const l = model.projekt.listen[0];
  const s = summarizeMatten(l);
  const kopf = sanitizeKopf(profile && profile.kopf);
  const { plan, onCover, folgeMatten, pages, cut, cutPages, cutShared } = matLayoutFinal(model, profile, s);
  const front = 1 + plan.more.length;
  const total = front + pages.length + cutPages.length;
  let noteSeen = false;
  const t = matSumTabelle(model, s);
  const { marks } = revisionState(l);
  const cutFirst = front + pages.length + 1;
  const sharedHtml = cutShared ? `<div class="pp-cut-inline">${cutBody(cutShared, cut.passtNicht)}</div>` : '';
  // erste Matten unter der Fortsetzung des Zusammenzugs (K5-1), die Schneideskizze dort, wenn keine Mattenseite folgt
  const folgeTail = folgeMatten.length ? `<h2>Matten</h2>${matTable(folgeMatten, marks)}${pages.length ? '' : sharedHtml}` : '';
  const more = plan.more.map((part, i) => {
    const html = coverMorePage(model, part, noteSeen, 2 + i, total, kopf, t, i === plan.more.length - 1 ? folgeTail : '');
    if (part.note.length) noteSeen = true;
    return html;
  });
  const coverTail = onCover ? `<h2>Matten</h2>${matTable(l.matten, marks)}${sharedHtml}` : '';
  return matCover(model, profile, s, plan, 1, total, coverTail, kopf, t) + more.join('')
    + pages.map((items, i) => matPage(model, items, front + i + 1, total, marks, i === pages.length - 1 ? sharedHtml : '', kopf)).join('')
    + cutPages.map((items, i) => cutPage(model, items, i === 0 && !cutShared ? cut.passtNicht : null, cutFirst + i, total, kopf)).join('');
}

export function renderPrint(model, profile = {}) {
  const l = model.projekt.listen[0];
  if (l.art === 'matten') return renderMattenPrint(model, profile);
  const s = summarize(l);
  const kopf = sanitizeKopf(profile && profile.kopf);
  const plan = planCover(model, profile, s);
  const pages = l.positionen.length ? paginate(l.positionen) : [];
  const front = 1 + plan.more.length;
  const total = front + pages.length;
  let noteSeen = false;
  const t = stabSumTabelle(model, s);
  const more = plan.more.map((part, i) => {
    const html = coverMorePage(model, part, noteSeen, 2 + i, total, kopf, t);
    if (part.note.length) noteSeen = true;
    return html;
  });
  const { marks } = revisionState(l);
  return cover(model, profile, s, plan, 1, total, kopf, t) + more.join('') + pages.map((items, i) => positionsPage(model, items, front + i + 1, total, marks, kopf)).join('');
}

// für Tests und die Messung im Browser: die Teile der knappen Rechnung (Höhen und Breiten in mm, wie sie angenommen werden)
export const teileMm = Object.freeze({ kopfTeile, objektMm, metaMm, revZeileMm, revKnappMm, dkRowKnapp, dkKnappMm, noteLineKnapp, noteKnappMm, matRowMm, matSumRowMm, stripMm, coverKnappMm, deckblattMm, planWith, matLayout, matLayoutFinal, matPasst, cutTeilMm, cutWarnMm, revRows, sumTeile, K, MAT, ENG });
