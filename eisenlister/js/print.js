// Ausdruck / PDF von Eisenlister Web nach dem Muster der SSHV/SIA-Richtlinie (Anhang A):
//   Seite 1  Deckblatt: Projektverfasser mit Logo, Listen-Nr., Plan-Nr., Objekt/Bauteil, Unternehmer, Datum,
//            gez./gepr./rev., Stahlsorte, Zusammenzug Fix-/Lagerlängen und bearbeitet je Ø, Distanzkörbe
//   ab 2     Positionen mit Kopf (Stahlsorte, Plan-Nr., Listen-Nr., Seite x/n)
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

export const ROWS_PER_PAGE = 10;

// Positionen auf Seiten verteilen (mindestens eine Positionsseite)
export function paginate(items, perPage = ROWS_PER_PAGE) {
  const pages = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}

const lines = (text) => String(text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
// lange Bemerkung (bis 200 Zeichen) in kleinerer Schrift, damit sie in die 21 mm hohe Zelle passt
const bemClass = (n) => (n > 140 ? ' class="xs"' : n > 90 ? ' class="s"' : '');
// Zeilen eines Textes bei höchstens n Zeichen je Zeile: Umbruch an Leerzeichen (nicht am geschützten), lange Wörter
// irgendwo (print.css: overflow-wrap: anywhere)
const wrapRows = (text, n) => lines(text).reduce((sum, line) => {
  let rows = 0;
  let used = n + 1;
  for (const word of line.split(/ +/).filter(Boolean)) {
    if (used + 1 + word.length <= n) { used += 1 + word.length; continue; }
    const k = Math.ceil(word.length / n);
    rows += k;
    used = word.length - (k - 1) * n;
  }
  return sum + Math.max(1, rows);
}, 0);
// Bemerkung der Positionsliste (30 mm breit, 21 mm hoch): Biegerolle auf eigener Zeile, darunter der Text. Die Stufe
// richtet sich nach den Zeilen, nicht nach den Zeichen – die Zeile der Biegerolle bricht für sich um. Zeichen je Zeile
// und Zeilen je Stufe im Browser nachgemessen (8.5 pt: 5 Zeilen, s: 6, xs: 8; Arial, deutsche Bemerkungen).
const BEM_STEPS = [['', 18, 5], [' class="s"', 21, 6]];
export const posBemClass = (roll, bem) => {
  const text = String(bem || '').replace(/\s*\n\s*/g, ' ');
  const step = BEM_STEPS.find(([, n, max]) => wrapRows(roll, n) + wrapRows(text, n) <= max);
  return step ? step[0] : ' class="xs"';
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

// Inhalt nach dem Zusammenzug auf Deckblatt und Folgeseiten verteilen.
// Ergebnis: { cover: { dk: [...], note: [...] }, more: [{ dk: [...], note: [...] }, …] }
export function planCover(model, profile = {}, s = summarize(model.projekt.listen[0])) {
  const l = model.projekt.listen[0];
  const noteLines = lines(l.bemerkung);
  const noteMm = (list) => (list.length ? 5 + list.reduce((sum, x) => sum + noteLineMm(x), 0) : 0);
  const dkMm = (list) => (list.length ? DK_HEAD_MM + list.reduce((sum, z) => sum + dkRowMm(z), 0) : 0);
  const total = revRows(l).length;
  let revs = total;
  // Platz für den Verweis «siehe Seite …» (9 mm) muss bleiben
  while (revs > 1 && PAGE_MM - FOOT_MM - coverFixedMm(model, s, profile, revs) < 9) revs -= 1;
  const free = PAGE_MM - FOOT_MM - coverFixedMm(model, s, profile, revs);
  if (dkMm(s.zubehoer) + noteMm(noteLines) <= free) return { cover: { dk: s.zubehoer, note: noteLines }, more: [], revs, left: free - dkMm(s.zubehoer) - noteMm(noteLines) };
  // passt nicht: Distanzkörbe bleiben auf dem Deckblatt, wenn sie mit dem Verweis allein Platz haben, sonst alles auf Folgeseiten
  const keepDk = s.zubehoer.length > 0 && dkMm(s.zubehoer) <= free - 9;
  const pages = [];
  const empty = () => ({ dk: [], note: [] });
  let page = empty();
  let left = PAGE_MM - FOOT_MM - STRIP_MM;
  const next = () => { pages.push(page); page = empty(); left = PAGE_MM - FOOT_MM - STRIP_MM; };
  if (!keepDk) {
    for (const z of s.zubehoer) {
      if (dkRowMm(z) > left && page.dk.length) next();
      left -= dkRowMm(z) + (page.dk.length ? 0 : DK_HEAD_MM);
      page.dk.push(z);
    }
  }
  for (const line of noteLines) {
    if (noteLineMm(line) + (page.note.length ? 0 : 5) > left && (page.note.length || page.dk.length)) next();
    left -= noteLineMm(line) + (page.note.length ? 0 : 5);
    page.note.push(line);
  }
  if (page.dk.length || page.note.length) pages.push(page);
  return { cover: { dk: keepDk ? s.zubehoer : [], note: [] }, more: pages, revs, left: free - (keepDk ? dkMm(s.zubehoer) : 0) - 9 };
}

const dkTable = (list) => (list.length ? `<h3>Distanzkörbe (DK) und Zubehör <span>Länge 2.50 m, Bund à 10 Stück</span></h3>
    <table class="pp-dk"><thead><tr><th>Typ</th><th class="n">Stück</th><th class="n">Höhe [cm]</th><th class="n">Gesamtlänge [m]</th><th>Bemerkungen</th></tr></thead><tbody>${list.map((z) => `<tr><td>${esc(z.art)}</td><td class="n">${z.stk || ''}</td><td class="n">${z.hoehe ? fixed(z.hoehe / 10, z.hoehe % 10 ? 1 : 0) : ''}</td><td class="n">${z.laengeM !== null ? fixed(z.laengeM, 2) : ''}</td><td>${esc(z.bemerkung)}</td></tr>`).join('')}</tbody></table>` : '');
const noteBlock = (list, label = 'Bemerkung:') => (list.length ? `<p class="pp-note"><strong>${label}</strong> ${list.map(esc).join('<br>')}</p>` : '');
// eine Zeile (7.5 pt auf 169 mm neben «Seite x/n», mit den Arial-Breiten nachgerechnet): nicht länger machen
const FOOT_TEXT = 'SSHV-Richtlinie Betonstahlverarbeitung 2025: ohne Angabe Biegerolle d3 (RL 3.1.2) · abgew. Länge = Summe der Aussenmasse (RL 4.2.1)';
const listLabel = (l) => (l.art === 'matten' ? 'Mattenliste Nr.' : 'Betonstahlliste Nr.');
const strip = (l, pageNo, pages) => `<div class="pp-strip"><div><span>STAHL</span><strong>${esc(l.sorte)}</strong></div><div><span>Plan Nr.</span><strong>${esc(l.planNr)}</strong></div><div><span>${listLabel(l)}</span><strong>${esc(l.listeNr)}</strong></div><div class="pp-page-no">${pageNo}/${pages}</div></div>`;

// Kopf des Deckblatts (Stab- und Mattenliste gleich): Projektverfasser, Listen-/Plan-Nr., Objekt, Unternehmer,
// Datum/gez./gepr./rev., Stahlsorte, Revisionen
function coverHead(model, profile, nRev = REV_ON_COVER) {
  const p = model.projekt;
  const l = p.listen[0];
  const logo = profile && profile.logo ? `<img class="pp-logo" src="${esc(profile.logo)}" alt="">` : '';
  return `<div class="pp-cover-head">
    <div class="pp-verfasser">${logo}<div>${br(p.verfasser) || '<span class="pp-empty">Projektverfasser</span>'}</div></div>
    <div class="pp-nr"><span>${listLabel(l)}</span><strong>${esc(l.listeNr || '')}</strong><span>Zu Plan Nr.</span><strong>${esc(l.planNr || '')}</strong></div>
  </div>
  <div class="pp-object"><strong>${esc(p.objekt || '')}</strong>${l.bauteil ? `<br>${esc(l.bauteil)}` : ''}${p.adresse ? `<br>${esc(p.adresse)}` : ''}</div>
  <div class="pp-meta-row">
    <div class="pp-unternehmer"><span>Unternehmer</span>${br(p.unternehmer)}</div>
    <table class="pp-meta"><tr><th>Datum:</th><td>${esc(l.datum)}</td></tr><tr><th>gez.:</th><td>${esc(l.gez)}</td></tr><tr><th>gepr.:</th><td>${esc(l.gepr)}</td></tr><tr><th>rev.:</th><td>${esc(l.rev)}</td></tr>${l.liefertermin ? `<tr><th>Liefertermin:</th><td>${esc(l.liefertermin)}</td></tr>` : ''}</table>
    <div class="pp-sorte">${esc(l.sorte)}</div>
  </div>
  ${revTable(l, nRev)}`;
}

// Bewehrungsgehalt unter dem Gesamttotal (nur mit Betonvolumen in der Liste); cols = Spalten der Tabelle (7 Stäbe, 5 Matten)
function gehaltRow(l, kg, cols) {
  const g = listeGehalt(l, kg);
  if (g.kgm3 === null) return '';
  return cols === 7
    ? `<tr class="pp-gehalt"><td colspan="2">Betonvolumen</td><td class="n">${fixed(g.m3, 2)} m³</td><td></td><td colspan="2">Bewehrungsgehalt</td><td class="n">${kgm3Text(g.kgm3)}</td></tr>`
    : `<tr class="pp-gehalt"><td colspan="2">Betonvolumen</td><td class="c">${fixed(g.m3, 2)} m³</td><td>Bewehrungsgehalt</td><td class="n">${kgm3Text(g.kgm3)}</td></tr>`;
}

function cover(model, profile, s, plan, pageNo, pages) {
  const p = model.projekt;
  const l = p.listen[0];
  const used = new Set([...s.fix.map((r) => r.ds), ...s.bearb.map((r) => r.ds)]);
  const dias = [...DIAMETERS, ...[...used].filter((d) => !DIAMETERS.includes(d))].sort((a, b) => a - b);
  const sumRows = dias.map((ds) => {
    const f = s.fix.find((r) => r.ds === ds);
    const b = s.bearb.find((r) => r.ds === ds);
    return `<tr><td>${ds}</td><td class="n">${f ? fixed(f.m, 2) : ''}</td><td class="n">${f ? fixed(f.kg, 2) : ''}</td><td class="n kgm">${fixed(kgPerM(ds), 3)}</td><td>${ds}</td><td class="n">${b ? fixed(b.m, 2) : ''}</td><td class="n">${b ? fixed(b.kg, 2) : ''}</td></tr>`;
  }).join('');
  const moved = [s.zubehoer.length && !plan.cover.dk.length ? 'Distanzkörbe' : '', lines(l.bemerkung).length && !plan.cover.note.length ? 'Bemerkung' : ''].filter(Boolean);
  const pagesMore = plan.more.length > 1 ? `${pageNo + 1}–${pageNo + plan.more.length}` : `${pageNo + 1}`;
  const more = plan.more.length ? `<p class="pp-note pp-more">${moved.join(' und ')}: siehe Seite ${pagesMore}</p>` : '';
  return `<section class="pp-page pp-cover">
  ${coverHead(model, profile, plan.revs)}
  <h2>Zusammenfassung der Betonstahlliste</h2>
  <table class="pp-sum">
    <colgroup><col style="width:14mm"><col><col><col style="width:22mm"><col style="width:14mm"><col><col></colgroup>
    <thead><tr><th colspan="3">Fix- und Lagerlängen</th><th>Meter-<br>gewicht</th><th colspan="3">Bearbeitet</th></tr>
    <tr><th>Ø mm</th><th class="n">Länge [m]</th><th class="n">Gewicht [kg]</th><th class="n">[kg/m]</th><th>Ø mm</th><th class="n">Länge [m]</th><th class="n">Gewicht [kg]</th></tr></thead>
    <tbody>${sumRows}</tbody>
    <tfoot><tr><td colspan="2">Total Fix- und Lagerlängen</td><td class="n">${fixed(s.totalFixKg, 2)} kg</td><td></td><td colspan="2">Total bearbeitet</td><td class="n">${fixed(s.totalBearbKg, 2)} kg</td></tr>
    <tr><td colspan="2">Anzahl Positionen</td><td class="n">${s.anzahl}</td><td></td><td colspan="2">Gesamttotal</td><td class="n strong">${fixed(s.totalKg, 2)} kg</td></tr>${gehaltRow(l, s.totalKg, 7)}</tfoot>
  </table>
  ${dkTable(plan.cover.dk)}
  ${noteBlock(plan.cover.note)}
  ${more}
  <div class="pp-foot"><span>${FOOT_TEXT}</span><span>Seite ${pageNo}/${pages}</span></div>
</section>`;
}

// Folgeseite des Deckblatts: Distanzkörbe und Bemerkung, die auf Seite 1 keinen Platz mehr hatten
function coverMorePage(model, part, continued, pageNo, pages) {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-cover-more">
  ${strip(l, pageNo, pages)}
  ${dkTable(part.dk)}
  ${noteBlock(part.note, continued ? 'Bemerkung (Fortsetzung):' : 'Bemerkung:')}
  <div class="pp-foot"><span>${l.art === 'matten' ? FOOT_TEXT_MAT : FOOT_TEXT}</span><span>Seite ${pageNo}/${pages}</span></div>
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

function positionsPage(model, items, pageNo, pages, marks = new Map()) {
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
  </table>
</section>`;
}

// ---------- Mattenliste ----------
const FOOT_TEXT_MAT = 'SSHV-Richtlinie 2025: Mattenliste (RL 4.2.3) · Länge und Breite in m · Lagermatten-Gewicht nach Händlerliste, Zuschnitt nach Fläche';
export const MAT_ROWS_PER_PAGE = 10;

// Höhen der Mattentabelle (print.css .pp-mat: Zeile 22.5 mm) – sicher gerechnet
const MAT_TITLE_MM = 9; // Überschrift «Matten» auf dem Deckblatt
const MAT_HEAD_MM = 11; // Tabellenkopf zweizeilig
const MAT_ROW_MM = 23.5; // Zeile und Linien
const matTableMm = (n) => MAT_HEAD_MM + n * MAT_ROW_MM;

function matCover(model, profile, s, plan, pageNo, pages, tail = '') {
  const l = model.projekt.listen[0];
  const rows = s.lager.map((r) => `<tr><td>${esc(r.typ)}</td><td class="n">${r.stk}</td><td class="c">${r.zuschnitt ? r.zuschnitt : ''}</td><td class="n">${fixed(r.m2, 2)}</td><td class="n">${fixed(r.kg, 2)}</td></tr>`);
  if (s.liste.stk) rows.push(`<tr><td>Listenmatten</td><td class="n">${s.liste.stk}</td><td></td><td class="n">${fixed(s.liste.m2, 2)}</td><td class="n">${fixed(s.liste.kg, 2)}</td></tr>`);
  const moved = [plan.zubehoer && !plan.cover.dk.length ? 'Distanzkörbe' : '', lines(l.bemerkung).length && !plan.cover.note.length ? 'Bemerkung' : ''].filter(Boolean);
  const pagesMore = plan.more.length > 1 ? `${pageNo + 1}–${pageNo + plan.more.length}` : `${pageNo + 1}`;
  const more = plan.more.length ? `<p class="pp-note pp-more">${moved.join(' und ')}: siehe Seite ${pagesMore}</p>` : '';
  return `<section class="pp-page pp-cover">
  ${coverHead(model, profile, plan.revs)}
  <h2>Zusammenfassung der Mattenliste</h2>
  <table class="pp-matsum">
    <thead><tr><th>Typ</th><th class="n">Stück</th><th class="c">davon Zuschnitt</th><th class="n">Fläche [m²]</th><th class="n">Gewicht [kg]</th></tr></thead>
    <tbody>${rows.join('') || '<tr><td colspan="5">–</td></tr>'}</tbody>
    <tfoot><tr><td colspan="4">Total Lagermatten</td><td class="n">${fixed(s.lagerKg, 2)} kg</td></tr>${s.liste.stk ? `<tr><td colspan="4">Total Listenmatten</td><td class="n">${fixed(s.listeKg, 2)} kg</td></tr>` : ''}
    <tr><td colspan="2">Anzahl Positionen</td><td class="c">${s.anzahl}</td><td>Gesamttotal</td><td class="n strong">${fixed(s.totalKg, 2)} kg</td></tr>${gehaltRow(l, s.totalKg, 5)}</tfoot>
  </table>
  ${dkTable(plan.cover.dk)}
  ${noteBlock(plan.cover.note)}
  ${more}
  ${tail}
  <div class="pp-foot"><span>${FOOT_TEXT_MAT}</span><span>Seite ${pageNo}/${pages}</span></div>
</section>`;
}

function matTable(items, marks = new Map()) {
  const rows = items.map((m) => {
    const f = matteFigures(m);
    const mark = marks.get(m.id);
    const typ = m.art === 'liste' ? `Listenmatte<br><small>Ø ${m.laengs.ds}/${m.laengs.e} längs<br>Ø ${m.quer.ds}/${m.quer.e} quer</small>` : `${esc(m.typ || 'Lagermatte')}${f.cut ? '<br><small>Zuschnitt</small>' : ''}`;
    const bent = m.biegung ? `<br><small>gebogen (${BIEGE_STAB[m.biegung.stab]})</small>` : '';
    return `<tr><td class="c strong">${m.pos}${mark ? revMarkSvg(mark, { size: 4.2, unit: 'mm', color: '#000' }) : ''}</td><td class="c">${m.stk}</td><td>${typ}${bent}</td><td class="n">${mMass(m.L)}</td><td class="n">${mMass(m.B)}</td><td class="n">${fixed(f.kgTotal, 2)}<br><small>${fixed(f.kgStk, 2)} kg/Stk.</small></td><td class="pp-form">${m.biegung ? biegeProfilSvg(m, { width: 240, height: 160, fontSize: 17 }) : matteSvg(m, { width: 300, height: 80, small: true, fixedSize: false })}</td><td class="pp-bem"><div${bemClass(String(m.bemerkung || '').length)}>${esc(m.bemerkung)}</div></td></tr>`;
  }).join('');
  return `<table class="pp-mat${items.some((m) => m.biegung) ? '' : ' pp-flat'}">
    <thead><tr><th>Position</th><th>Stk.</th><th>Typ</th><th class="n">Länge<br>m</th><th class="n">Breite<br>m</th><th class="n">Gewicht<br>kg</th><th>${items.some((m) => m.biegung) ? 'Skizze (Längsstäbe waagrecht) bzw. Biegeform (cm)' : 'Skizze (Längsstäbe waagrecht)'}</th><th>Bemerkungen</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function matPage(model, items, pageNo, pages, marks = new Map(), tail = '') {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-list">
  ${strip(l, pageNo, pages)}
  ${matTable(items, marks)}
  ${tail}
</section>`;
}

// ---------- Schneideskizze der Lagermatten-Zuschnitte (matten-schnitt.js) ----------
// Je Mattentyp ein Kopf, darunter die Schnittbilder zu zweit nebeneinander. Umbruch nach Höhe in mm: die Höhe einer
// Zeichnung folgt aus dem Seitenverhältnis des SVG bei CUT_COL_MM Breite; ein Typkopf bleibt nie allein unten stehen.
const CUT_SVG_W = 340; // SVG-Breite für den Druck: Schrift 10 px ≈ 7.6 pt bei 91 mm
const CUT_COL_MM = 91; // (188 mm − 6 mm Abstand) / 2
const CUT_TITLE_MM = 7 + 5; // Überschrift und Legende
const CUT_HEAD_MM = 11; // Typ und Kennzahlen
const CUT_GAP_MM = 3;
const CUT_GAP_TOP_MM = 6; // Abstand zur Mattentabelle, wenn die Skizze auf derselben Seite beginnt
const CUT_CAP_LINE_MM = 3.6; // Bildtext 8 pt
const CUT_CAP_CHARS = 52;
const CUT_FIG_MAX_MM = 120; // = print.css .pp-cut-fig svg max-height
const svgRatio = (svg) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); return m ? Number(m[2]) / Number(m[1]) : 0.5; };

// startMm: freie Höhe unten auf der letzten Mattenseite – die Skizze beginnt dort, wenn der erste Typ mit seiner
// ersten Bildzeile Platz hat; sonst bleibt die erste Seite leer ([]) und die Skizze beginnt auf einer neuen Seite.
export function planCutPages(cut, startMm = null) {
  const pages = [];
  let page = [];
  const shared = startMm !== null;
  // Hinweis «grösser als die ganze Matte» oben auf der ersten Seite: je angefangene 110 Zeichen eine Zeile
  const warnMm = cut.passtNicht.length ? 3 + Math.ceil((cut.passtNicht.length * 9 + 60) / 110) * LINE_MM : 0;
  let left = (shared ? startMm - CUT_GAP_TOP_MM : PAGE_MM - STRIP_MM) - CUT_TITLE_MM - warnMm;
  const next = () => {
    const carry = shared && !pages.length && !page.length; // Hinweis zieht mit auf die neue Seite
    pages.push(page);
    page = [];
    left = PAGE_MM - STRIP_MM - CUT_TITLE_MM - (carry ? warnMm : 0);
  };
  let n = 0;
  for (const g of cut.gruppen) {
    const figs = g.bilder.map((b) => {
      const svg = schnittSvg(g, b, { width: CUT_SVG_W, id: `pcut${n++}` });
      const t = bildText(b);
      const capMm = Math.max(1, Math.ceil((t.welche.length + 2 + t.teile.length) / CUT_CAP_CHARS)) * CUT_CAP_LINE_MM;
      return { svg, t, mm: Math.min(CUT_FIG_MAX_MM, CUT_COL_MM * svgRatio(svg)) + capMm + CUT_GAP_MM };
    });
    const rows = [];
    for (let i = 0; i < figs.length; i += 2) rows.push(figs.slice(i, i + 2));
    const head = (cont) => ({ kind: 'head', g, cont });
    // Kopf nur mit der ersten Zeile zusammen
    const firstMm = CUT_HEAD_MM + (rows.length ? Math.max(...rows[0].map((f) => f.mm)) : 0);
    if ((page.length || (shared && !pages.length)) && firstMm > left) next();
    page.push(head(false));
    left -= CUT_HEAD_MM;
    for (const row of rows) {
      const mm = Math.max(...row.map((f) => f.mm));
      if (mm > left && page.length > 1) { next(); page.push(head(true)); left -= CUT_HEAD_MM; }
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

function cutPage(model, items, passtNicht, pageNo, pages) {
  const l = model.projekt.listen[0];
  return `<section class="pp-page pp-list pp-cut">
  ${strip(l, pageNo, pages)}
  ${cutBody(items, passtNicht)}
</section>`;
}

function renderMattenPrint(model, profile) {
  const l = model.projekt.listen[0];
  const s = summarizeMatten(l);
  const zubehoer = summarizeAccessories(l.zubehoer);
  // Platz auf dem Deckblatt wie bei der Stabliste schätzen (die Mattentabelle ist kürzer – sicher gerechnet)
  const matRows = s.lager.length + (s.liste.stk ? 1 : 0);
  const plan = { ...planCover(model, profile, { fix: [], bearb: [], zubehoer, matRows, matFoot: s.liste.stk ? 3 : 2 }), zubehoer: zubehoer.length > 0 };
  // kurze Liste: Matten aufs Deckblatt (unter Zusammenzug, Distanzkörbe und Bemerkung), sonst eigene Seiten
  const onCover = l.matten.length > 0 && !plan.more.length && MAT_TITLE_MM + matTableMm(l.matten.length) <= plan.left;
  const pages = l.matten.length && !onCover ? paginate(l.matten, MAT_ROWS_PER_PAGE) : []; // nur Zubehör: keine leere Seite
  // Platz unten auf der Seite, wo die Matten enden: dort beginnt die Schneideskizze, wenn ihr erster Typ Platz hat
  const lastMm = onCover ? plan.left - MAT_TITLE_MM - matTableMm(l.matten.length)
    : pages.length ? PAGE_MM - STRIP_MM - RESERVE_MM - matTableMm(pages[pages.length - 1].length) : null;
  const cut = schnittPlan(l);
  let cutPages = [];
  let cutShared = null;
  if (cut.gruppen.length) {
    const startMm = lastMm !== null && lastMm >= 60 ? lastMm : null;
    cutPages = planCutPages(cut, startMm);
    if (startMm !== null) {
      const first = cutPages.shift();
      if (first.length) cutShared = first;
    }
  } else if (cut.passtNicht.length) cutPages = [[]];
  const front = 1 + plan.more.length;
  const total = front + pages.length + cutPages.length;
  let noteSeen = false;
  const more = plan.more.map((part, i) => {
    const html = coverMorePage(model, part, noteSeen, 2 + i, total);
    if (part.note.length) noteSeen = true;
    return html;
  });
  const { marks } = revisionState(l);
  const cutFirst = front + pages.length + 1;
  const sharedHtml = cutShared ? `<div class="pp-cut-inline">${cutBody(cutShared, cut.passtNicht)}</div>` : '';
  const coverTail = onCover ? `<h2>Matten</h2>${matTable(l.matten, marks)}${sharedHtml}` : '';
  return matCover(model, profile, s, plan, 1, total, coverTail) + more.join('')
    + pages.map((items, i) => matPage(model, items, front + i + 1, total, marks, i === pages.length - 1 ? sharedHtml : '')).join('')
    + cutPages.map((items, i) => cutPage(model, items, i === 0 && !cutShared ? cut.passtNicht : null, cutFirst + i, total)).join('');
}

export function renderPrint(model, profile = {}) {
  const l = model.projekt.listen[0];
  if (l.art === 'matten') return renderMattenPrint(model, profile);
  const s = summarize(l);
  const plan = planCover(model, profile, s);
  const pages = l.positionen.length ? paginate(l.positionen) : [];
  const front = 1 + plan.more.length;
  const total = front + pages.length;
  let noteSeen = false;
  const more = plan.more.map((part, i) => {
    const html = coverMorePage(model, part, noteSeen, 2 + i, total);
    if (part.note.length) noteSeen = true;
    return html;
  });
  const { marks } = revisionState(l);
  return cover(model, profile, s, plan, 1, total) + more.join('') + pages.map((items, i) => positionsPage(model, items, front + i + 1, total, marks)).join('');
}
