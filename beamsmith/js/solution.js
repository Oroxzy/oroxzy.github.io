// Lösungsweg im Stil der Musterlösungen (ΣH = 0, ΣM = 0 (DP), ΣV = 0, Kontrolle).
import { fixed, label, measure, escapeHtml, texName, htmlName, length, readNumber, numberIssue } from '../shared/format.js';
import {
  tex, unit, step, why, relation, listText, roundingNote, approxMark,
  sumTitle, checkTitle, AXIS_HINT, SENSE_HINT, NO_HORIZONTAL, senseHtml, senseTex, turn, momentTerm, signedSum,
  equationTex, reactionTex, pivotSwitch,
} from '../shared/steps.js';
import { cantileverBlocks, continuousBlocks } from './solution-continuous.js';
import { t, t_, tr } from '../shared/i18n.js';
import { termsBox } from '../shared/design-terms.js';

// Bausteine aus shared/steps.js, hier weitergereicht (andere Module holen sie aus solution.js)
export { tex, unit, step, why, relation };

// Gleichgewicht nach dem gemeinsamen Baustein in shared/steps.js wie StatiCulator Web (Prüfrunde 2, X-4): Titel
// „ΣH = 0“, Glieder der Momentensumme mit Einheiten und ↻/↺, Lagerkräfte immer mit Einheit, Drehpunkt-Knöpfe im Schritt.
// Kragarm und Durchlaufträger (solution-continuous.js) nutzen dieselben Bausteine.

// Zahl für TeX mit echtem Minus.
export function n(value, decimals) {
  return fixed(value, decimals);
}

// Resultierende einer Streckenlast als Produkt: Rechteck (q · l), Dreieck einer Trapezlast (½ · Δq · l). Wert und Länge
// ohne Informationsverlust (1.75 bleibt 1.75 auch bei einer Dezimale), sonst ergibt das Produkt nicht die Resultierende.
// withUnits: „10.00 kN/m · 4.00 m“ (Glied der Momentensumme)
export function qProduct(term, decimals, withUnits = false) {
  const q = `${length(term.q, decimals)}${withUnits ? unit('kN/m') : ''}`;
  const l = `${length(term.length, decimals)}${withUnits ? unit('m') : ''}`;
  return term.half ? `\\tfrac{1}{2} \\cdot ${q} \\cdot ${l}` : `${q} \\cdot ${l}`;
}

// Teil einer Trapezlast als Text: „q1 (Rechteck)“ bzw. „q1 (Dreieck)“
export function qLabel(term) {
  if (!term.part) return htmlName(term.label);
  const tri = term.part === 'tri';
  // Teil einer an der Nullstelle geteilten Last („q1 (Teil 1)“): eine Klammer, „q1 (Teil 1, Dreieck)“
  // (statik.js übersetzt den Namen schon beim Teilen: englisch „q1 (part 1)“)
  const split = String(term.label).match(/^(.*) \((?:Teil|part) (\d+)\)$/);
  if (split) return tri ? tr`${htmlName(split[1])} (Teil ${split[2]}, Dreieck)` : tr`${htmlName(split[1])} (Teil ${split[2]}, Rechteck)`;
  return tri ? tr`${htmlName(term.label)} (Dreieck)` : tr`${htmlName(term.label)} (Rechteck)`;
}

// Betrag einer Einzelkraft im Lösungsweg: gegebene Lasten so, wie sie eingegeben sind (length(): 23.85 kN bleibt 23.85
// auch bei einer Dezimale), eine Reaktion aus einem früheren Schritt (A_x) so gerundet, wie sie dort als Ergebnis steht
export function forceText(term, decimals) {
  return term.kind === 'rx' ? n(term.force, decimals) : length(term.force, decimals);
}

// Betrag einer Kraft so, wie sie in der Zeile steht (Zahl bzw. Produkt q · l), für relation() und für „=“ oder „≈“
// in der Erklärung beim Überfahren (gleich wie StatiCulator Web, Prüfrunde 12.12.)
export function shownForce(term, decimals) {
  if (term.kind === 'q') return (term.half ? 0.5 : 1) * Math.abs(Number(length(term.q, decimals))) * Math.abs(Number(length(term.length, decimals)));
  return Math.abs(Number(forceText(term, decimals)));
}

// „=“ oder „≈“ als Text (Erklärung beim Überfahren, Hebelarm-Plakette in app.js): ergibt der gerechnete Wert, auf die
// Stellen der gezeigten Zahl gerundet, genau diese Zahl? Wie relation() in shared/steps.js, ohne dessen Zähler
export function shownSign(calc, shown) {
  const digits = (String(shown).split('.')[1] || '').length;
  return Number.isFinite(calc) && fixed(calc, digits) === String(shown) ? '=' : '≈';
}

// Glied der Momentensumme mit Einheiten: „10.00 kN · 2.00 m“, Streckenlast „(10.00 kN/m · 4.00 m) · 2.00 m“
export function momentBody(term, decimals) {
  if (term.kind === 'q') return momentTerm(`(${qProduct(term, decimals, true)})`, length(term.lever, decimals), '');
  return momentTerm(forceText(term, decimals), length(term.lever, decimals));
}

// Summe der Momentenglieder Kraft · Hebelarm mit den gezeigten Zahlen (Vorzeichen: im Uhrzeigersinn positiv)
export function shownMomentSum(terms, decimals) {
  return terms.reduce((sum, t) => sum + Math.sign(t.moment) * shownForce(t, decimals) * Number(length(t.lever, decimals)), 0);
}

// Glied für den Hover markieren: data-term="…" (siehe app.js)
const mark = (key, body) => `\\htmlData{term=${key}}{${body}}`;

// Zeile der Gliedertabelle (auch solution-continuous.js): gegebene Werte wie eingegeben, Resultierende und Momente gerundet
export function termRow(term, decimals, key = '') {
  const dirArrow = { up: '↑', down: '↓', right: '→', left: '←' }[term.dir] || '';
  const what = term.kind === 'q' ? `${qLabel(term)} = ${term.half ? '½ · ' : ''}${length(term.q, decimals)} kN/m · ${length(term.length, decimals)} m` : htmlName(term.label);
  const sense = term.lever < 1e-9 || Math.abs(term.moment) < 1e-12 ? '–' : senseHtml(term.moment);
  return `<tr${key ? ` data-term="${key}"` : ''}><td>${what}</td><td class="num">${term.kind === 'q' ? fixed(term.force, decimals) : forceText(term, decimals)} kN ${dirArrow}</td><td class="num">${length(term.lever, decimals)} m</td><td class="c">${sense}</td><td class="num">${label(term.moment, decimals)}</td></tr>`;
}

// Aufklappbare Tabelle der Momentenglieder (auch solution-continuous.js): Zeilen und Summe der bekannten Glieder
export function termsTableHtml(rowsHtml, sumText) {
  return `<details class="sol-details"><summary>${t('Glieder der Momentensumme (Kraft · Hebelarm)')}</summary><table class="sol-table"><thead><tr><th>${t('Kraft')}</th><th class="num">${t('Betrag')}</th><th class="num">${t('Hebelarm')}</th><th class="c">${t('Drehsinn')}</th><th class="num">${t('Moment [kNm]')}</th></tr></thead><tbody>${rowsHtml}<tr class="sum"><td colspan="4">${t('Summe der bekannten Glieder')}</td><td class="num">${sumText}</td></tr></tbody></table></details>`;
}

// ---------- Erklärmodus: „Warum?“-Boxen mit den Werten der Aufgabe ----------

function explainH(result, decimals) {
  const h = result.steps.h;
  const fixedSupports = result.reactions.filter((r) => r.type === 'fest');
  const rollers = result.reactions.filter((r) => r.type !== 'fest');
  const sumH = h.terms.reduce((sum, t) => sum + t.value, 0);
  const paragraphs = [];
  if (h.unknown) {
    const roller = rollers[0];
    paragraphs.push(roller
      ? tr`Waagrecht kann nur das Festlager <b>${escapeHtml(h.supportName)}</b> eine Kraft aufnehmen (${htmlName(h.unknown)}). Das Loslager <b>${escapeHtml(roller.name)}</b> rollt waagrecht weg und überträgt nur senkrechte Kräfte.`
      : tr`Hier sind beide Lager Festlager: Waagrecht könnten beide eine Kraft aufnehmen, das ist mit den drei Gleichgewichtsbedingungen nicht eindeutig. Vereinfachend wird die ganze Horizontalkraft dem Lager <b>${escapeHtml(h.supportName)}</b> zugewiesen (${htmlName(h.unknown)}).`);
    paragraphs.push(t('Darum steht in ΣH = 0 nur <b>eine</b> Unbekannte – diese Gleichung löst man zuerst. ')
      + (h.terms.length
        ? h.result >= 0
          ? tr`Die Horizontallasten ergeben zusammen ${fixed(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${fixed(Math.abs(h.result), decimals)} kN nach rechts wirken.`
          : tr`Die Horizontallasten ergeben zusammen ${fixed(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${fixed(Math.abs(h.result), decimals)} kN nach links wirken.`
        : t('Ohne Horizontallasten ist sie sofort 0.')));
  } else if (h.terms.length) {
    paragraphs.push(tr`Kein Lager nimmt waagrechte Kräfte auf (${rollers.length} Loslager). Das geht nur, weil sich die Horizontallasten gegenseitig aufheben.`);
  } else {
    paragraphs.push(fixedSupports.length
      ? tr`Es wirken keine waagrechten Lasten, das Festlager ${escapeHtml(fixedSupports[0].name)} muss also waagrecht nichts aufnehmen.`
      : t('Es wirken keine waagrechten Lasten.'));
  }
  paragraphs.push(t('<i>Warum nicht mit ΣV anfangen?</i> In ΣV stehen beide senkrechten Reaktionen – zwei Unbekannte in einer Gleichung lassen sich nicht lösen.'));
  return why(t('Warum zuerst ΣH?'), paragraphs);
}

function explainM(result, decimals) {
  const m = result.steps.m;
  const other = m.unknown.split('_')[0];
  const qTerms = m.terms.filter((term) => term.kind === 'q');
  // Wert und Länge wie im Produkt der Gleichung; „≈“, wenn die gezeigten Zahlen die Resultierende nicht genau ergeben
  const qList = qTerms.map((term) => {
    const force = fixed(term.force, decimals);
    return relation(shownForce(term, decimals), force) === '='
      ? tr`${qLabel(term)}: ${term.half ? '½ · ' : ''}${length(term.q, decimals)} kN/m · ${length(term.length, decimals)} m = ${force} kN bei x = ${measure(term.x)} m`
      : tr`${qLabel(term)}: ${term.half ? '½ · ' : ''}${length(term.q, decimals)} kN/m · ${length(term.length, decimals)} m ≈ ${force} kN bei x = ${measure(term.x)} m`;
  }).join('; ');
  return why(tr`Warum um Lager ${escapeHtml(m.pivot)}?`, [
    tr`Um den Drehpunkt <b>${escapeHtml(m.pivot)}</b> dreht die Reaktion in ${escapeHtml(m.pivot)} nicht – ihr Hebelarm ist 0. So bleibt in ΣM = 0 nur <b>${htmlName(m.unknown)}</b> als Unbekannte.`,
    tr`Hebelarm = senkrechter Abstand der Wirkungslinie zum Drehpunkt: bei senkrechten Kräften der waagrechte Abstand, bei waagrechten Kräften der Höhenunterschied. ${htmlName(m.unknown)} hat hier den Hebelarm ${length(m.unknownLever, decimals)} m.`,
    qTerms.length
      ? qTerms.some((term) => term.part)
        ? tr`Eine Streckenlast ersetzt man durch ihre Resultierende R = q · l in ihrer Mitte; eine Trapezlast teilt man in ein Rechteck (kleinerer Wert, R in der Mitte) und ein Dreieck (Differenz Δq, R = ½ · Δq · l im Drittelspunkt auf der Seite des grösseren Werts): ${qList}.`
        : tr`Eine Streckenlast ersetzt man durch ihre Resultierende R = q · l in ihrer Mitte: ${qList}.`
      : '',
    t('Vorzeichen: im Uhrzeigersinn <span class="rot" data-rot="cw">↻</span> positiv, dagegen <span class="rot" data-rot="ccw">↺</span> negativ. <span class="no-print"><b>Fahre mit der Maus über ein Glied</b> (auf dem Handy: antippen) – die Skizze zeigt dann die Kraft und ihren Hebelarm.</span>'),
    tr`<i>Warum nicht um ${escapeHtml(other)}?</i> Geht genauso – dann rechnet man zuerst ${escapeHtml(m.pivot)}<sub>z</sub> aus. Man wählt einen Punkt, durch den möglichst viele unbekannte Kräfte gehen. `
      + t('<i>Typische Fehler:</i> Streckenlast am Rand statt in ihrer Mitte angesetzt, Hebelarm vom falschen Punkt aus gemessen.'),
  ]);
}

function explainV(result, decimals) {
  const v = result.steps.v;
  return why(t('Warum jetzt ΣV?'), [
    tr`Nach ΣM ist ${htmlName(v.knownName)} = ${label(v.known, decimals)} kN bekannt. In ΣV = 0 fehlt jetzt nur noch <b>${htmlName(v.unknown)}</b>.`,
    v.downward >= 0
      ? tr`Nach oben positiv, Lasten nach unten also negativ. Die senkrechten Lasten ergeben zusammen ${fixed(Math.abs(v.downward), decimals)} kN nach unten.`
      : tr`Nach oben positiv, Lasten nach unten also negativ. Die senkrechten Lasten ergeben zusammen ${fixed(Math.abs(v.downward), decimals)} kN nach oben.`,
    t('Kommt eine Reaktion negativ heraus, zeigt sie nach unten: Das Lager hält den Träger fest, zum Beispiel bei einem langen Kragarm.'),
  ]);
}

function explainCheck(result, decimals) {
  const c = result.steps.check;
  const ok = Math.abs(c.residual) < 1e-6;
  return why(t('Wozu die Kontrolle?'), [
    tr`Zur Kontrolle bildet man ΣM um den <b>anderen</b> Punkt ${escapeHtml(c.pivot)} – jetzt mit allen Lasten und beiden Reaktionen. Diese Gleichung wurde zum Rechnen nicht benutzt, sie prüft also wirklich.`,
    ok
      ? tr`Hier kommt ${label(c.residual, Math.max(decimals, 2))} kNm heraus: Die Reaktionen stimmen.`
      : t('Hier kommt nicht 0 heraus – dann steckt ein Fehler in einem Vorzeichen oder Hebelarm.'),
  ]);
}

function explainForces(forces, zeros, decimals, supportsX = []) {
  // Kragarm: Träger ragt über ein Lager hinaus; Einzelmomente (Stiel, Horizontalkraft mit Hebelarm) lassen M springen
  const cantilever = supportsX.length > 0 && (forces.xmin < Math.min(...supportsX) - 1e-9 || forces.xmax > Math.max(...supportsX) + 1e-9);
  const couples = forces.couples && forces.couples.length > 0;
  return why(t('Wie liest man V und M?'), [
    t('V springt bei Einzellasten und Lagerkräften um deren Betrag. Unter einer Streckenlast steigt oder fällt V gleichmässig (Steigung = −q); unter einer Trapez- oder Dreieckslast ist V eine Parabel und M eine Kurve 3. Grades.'),
    zeros.length
      // „bei x = 2.40 m, 3.00 m und 4.83 m“ (die Vorlage setzt das letzte „m“), wie StatiCulator Web
      ? tr`Wo V das Vorzeichen wechselt – hier bei x = ${listText(zeros.map((z, i) => (i < zeros.length - 1 ? `${measure(z.x)} m` : measure(z.x))))} m –, hat M ein Extremum, denn die Steigung von M ist V (dM/dx = V).`
      : t('V wechselt innerhalb eines Feldes nicht das Vorzeichen; das grösste Moment liegt dann an einer Last oder einem Lager.'),
    // label: negative Werte mit echtem Minus „−“ wie in der übrigen Ausgabe
    tr`M<sub>max</sub> = ${label(forces.mMax.m, decimals)} kNm bei x = ${measure(forces.mMax.x)} m`
      + (Math.abs(forces.mMin.m) > 1e-9 ? `${tr`, M<sub>min</sub> = ${label(forces.mMin.m, decimals)} kNm bei x = ${measure(forces.mMin.x)} m`}${cantilever ? t(' (beim Kragarm meist das Stützmoment über dem Lager)') : ''}.` : '.'),
    // BeamSmith kennt keine Horizontallasten: Einzelmomente im Träger kommen nur von Einspannungen
    couples
      ? t('An einem freien Trägerende und an einem Fest- oder Loslager am Trägerende ist M = 0. Eine Einspannung nimmt dagegen ein Moment auf: Dort ist M betragsmässig gleich dem Einspannmoment, meist negativ (Zug oben).')
      : t('An einem freien Trägerende und an einem Lager am Trägerende ist M = 0: Dort kann kein Moment aufgenommen werden.'),
    supportsX.length > 2
      ? t('Über den Innenlagern eines Durchlaufträgers ist M meist negativ (Stützmoment, Zug oben); dort springt V um die Lagerkraft. Im Feld dazwischen liegt das positive Feldmoment.')
      : '',
  ]);
}

// Modulebene: deutsch (nur markiert); renderSolution gibt den Text mit t() aus
const BLOCKED_TEXT = t_('Noch kein Lösungsweg: zuerst die rote Meldung oben beheben.');
// Ohne Lasten (wie StatiCulator SC2-21): eine Zeile mit dem nächsten Schritt statt der Schritte mit Nullen
const NO_LOADS_TEXT = t_('Noch keine Lasten – unten links „+ Einzellast“ oder „+ Streckenlast“.');
export const SOLUTION_BLOCKED = `<p class="sol-blocked">${BLOCKED_TEXT}</p>`;

// Mindestens eine Last (Einzellast, Streckenlast oder Eigengewicht) im System; exportiert für die App (Flächen ohne
// Lasten ausblenden, wie StatiCulator SC2-21)
export function hasLoads(result) {
  const resolved = (result && result.resolved) || {};
  return (resolved.points || []).length + (resolved.qloads || []).length > 0;
}

// Kopf des Lösungswegs wie StatiCulator: Hinweis zu „≈“ (nur wenn relation() seit der Markierung approx eines lieferte,
// nicht wegen „≈“ im Text), Lagerkräfte als Karten, Schritte
function solutionHtml(result, decimals, stepsHtml, approx) {
  return `${roundingNote(approx)}${summaryChips(result, decimals)}${stepsHtml}`;
}

// options.deflection: Grundlage der Biegelinie wie im Bild (app.js deflectionInfo: gewähltes Profil der Bemessung oder
// E und I der Karte „Träger“); ohne Angabe E und I des Rechenkerns
// Stufe „Erklärt“: je Schritt die Box „Begriffe“ mit den neuen Formelzeichen (shared/design-terms.js), vor der
// „Warum?“-Box; jeder Begriff nur beim ersten Schritt, in dem er vorkommt
function withTerms(blocks, explain) {
  if (!explain) return blocks;
  const seen = new Set();
  return blocks.map((html) => {
    const box = termsBox(html, seen);
    if (!box) return html;
    const at = html.indexOf('<details class="why"');
    return at >= 0 ? html.slice(0, at) + box + html.slice(at) : html.replace(/<\/section>$/, `${box}</section>`);
  });
}

// Erklärsatz, nur in der Stufe „Erklärt“ (die Stufen „Übersicht“ und „Prüfung“ bleiben, wie sie sind)
export const explainNote = (html) => `<p class="sol-note">${html}</p>`;

export function renderSolution(result, forces, decimals = 2, options = {}) {
  const explain = !!options.explain;
  const basis = options.deflection || null;
  if (!result) return '';
  const blocks = [];

  // Nicht lösbar: Die rote Meldung steht schon oben in der Ergebniskarte, hier nicht noch einmal
  if (!result.ok) return `<p class="sol-blocked">${t(BLOCKED_TEXT)}</p>`;
  // Ohne Lasten: eine Zeile statt der Schritte mit Nullen (wie StatiCulator SC2-21)
  if (!hasLoads(result)) return `<p class="sol-blocked">${t(NO_LOADS_TEXT)}</p>`;
  const approx = approxMark();
  // Kragarm mit Einspannung und statisch unbestimmte Systeme: eigener Lösungsweg (solution-continuous.js)
  if (result.kind === 'cantilever') {
    const own = cantileverBlocks(result, decimals, explain);
    return solutionHtml(result, decimals, withTerms([...own, ...tailBlocks(result, forces, decimals, explain, own.length + 1, basis)], explain).join(''), approx);
  }
  if (result.kind === 'continuous') {
    const own = continuousBlocks(result, decimals, explain);
    return solutionHtml(result, decimals, withTerms([...own, ...tailBlocks(result, forces, decimals, explain, own.length + 1, basis)], explain).join(''), approx);
  }

  const { steps } = result;

  // 1) ΣH = 0
  {
    const h = steps.h;
    let body = '';
    if (!h.unknown && h.terms.length) {
      // kein Lager nimmt H auf, die Horizontalkräfte heben sich aber auf (gegebene Lasten wie eingegeben)
      const terms = h.terms.map((term) => ({ sign: Math.sign(term.value) || 1, body: `${length(Math.abs(term.value), decimals)}${unit('kN')}` }));
      body = `<div class="sol-eq">${tex(`\\Sigma H = ${signedSum(terms)} = 0\\ \\checkmark`)}</div><p class="sol-note">${t('Die Horizontalkräfte heben sich gegenseitig auf.')}</p>`;
    } else if (!h.unknown) {
      body = `<p class="sol-note">${t(NO_HORIZONTAL)}</p>`;
    } else {
      const shown = h.terms.map((term) => ({ sign: Math.sign(term.value) || 1, text: length(Math.abs(term.value), decimals) }));
      const terms = [{ sign: 1, body: mark('hu', texName(h.unknown)) }, ...shown.map((term, i) => ({ sign: term.sign, body: mark(`h:${i}`, term.text) }))];
      body += `<div class="sol-eq">${tex(equationTex('H', terms))}</div>`;
      if (!h.terms.length) body += `<p class="sol-note">${t(NO_HORIZONTAL)}</p>`;
      // Ergebnis direkt aus den gezeigten Lasten: „=“ nur, wenn ihre Summe gerundet das gezeigte Ergebnis gibt
      const calc = -shown.reduce((sum, term) => sum + term.sign * Number(term.text), 0);
      body += `<div class="sol-res">${tex(reactionTex(h.unknown, h.result, decimals, ['right', 'left'], 'kN', relation(calc, n(h.result, decimals))))}</div>`;
    }
    if (explain) body += explainH(result, decimals);
    blocks.push(step(1, sumTitle('H'), AXIS_HINT.H, body));
  }

  // 2) ΣM = 0 um den Drehpunkt
  {
    const m = steps.m;
    const zeroLever = m.terms.filter((term) => term.lever < 1e-9);
    const active = m.terms.filter((term) => term.lever >= 1e-9 && Math.abs(term.moment) > 1e-12);
    // Jedes Glied mit Drehpfeil davor (↻ im Uhrzeigersinn, ↺ dagegen) und mit Einheiten
    const unknownItem = { sign: m.unknownSense, body: mark('mu', turn(m.unknownSense, momentTerm(texName(m.unknown), length(m.unknownLever, decimals), ''))) };
    const items = [unknownItem, ...m.terms
      .map((term, i) => ({ term, i }))
      .filter(({ term }) => active.includes(term))
      .map(({ term, i }) => ({ sign: Math.sign(term.moment), body: mark(`m:${i}`, turn(Math.sign(term.moment), momentBody(term, decimals))) }))];
    // Drehpunkt direkt hier umschalten; die Rechnung folgt sofort.
    let body = pivotSwitch((result.reactions || []).map((r) => r.name), m.pivot);
    body += `<div class="sol-eq">${tex(equationTex('M', items, m.pivot))}</div>`;
    if (Math.abs(m.known) > 1e-9) {
      const knownText = m.known > 0 ? t('im Uhrzeigersinn') : t('gegen den Uhrzeigersinn');
      body += `<p class="sol-note">${tr`Resultierendes Moment der bekannten Kräfte um ${escapeHtml(m.pivot)}: ${tex(`${n(Math.abs(m.known), decimals)}${unit('kNm')}\\ ${senseTex(m.known)}`)} (${knownText}). ${htmlName(m.unknown)} muss es mit Gegendrehung ausgleichen.`}</p>`;
    }
    const rhs = -m.known * m.unknownSense;
    const rhsText = n(rhs, decimals);
    const leverText = length(m.unknownLever, decimals);
    body += `<div class="sol-eq">${tex(`${texName(m.unknown)} \\cdot ${leverText}${unit('m')} ${relation(-shownMomentSum(active, decimals) * m.unknownSense, rhsText)} ${rhsText}${unit('kNm')}`)}</div>`;
    // Die Division ausgeschrieben: „=“ nur, wenn die gezeigten Zahlen genau das gezeigte Ergebnis ergeben
    // (111.64 / 5.25 = 21.265 → 21.26, das Ergebnis aus den genauen Werten ist 21.27: „≈“)
    const resultText = n(m.result, decimals);
    body += `<div class="sol-eq">${tex(`${texName(m.unknown)} = \\dfrac{${rhsText}}{${leverText}} ${relation(Number(rhsText) / Number(leverText), resultText)} ${resultText}${unit('kN')}`)}</div>`;
    body += `<div class="sol-res">${tex(reactionTex(m.unknown, m.result, decimals))}</div>`;

    // Gliedertabelle (gegebene Werte wie eingegeben, Resultierende und Momente gerundet)
    const rows = m.terms.map((term, i) => termRow(term, decimals, `m:${i}`));
    const unknownRow = `<tr class="unknown" data-term="mu"><td>${tr`${htmlName(m.unknown)} (gesucht)`}</td><td class="num">?</td><td class="num">${length(m.unknownLever, decimals)} m</td><td class="c">${senseHtml(m.unknownSense)}</td><td class="num">${m.unknownSense > 0 ? '+' : '−'}${length(m.unknownLever, decimals)} · ${htmlName(m.unknown)}</td></tr>`;
    body += termsTableHtml(`${unknownRow}${rows.join('')}`, label(m.known, decimals));
    if (zeroLever.length) {
      body += `<p class="sol-note">${tr`Hebelarm 0 (Wirkungslinie durch den Drehpunkt): ${zeroLever.map((term) => qLabel(term)).join(', ')}.`}</p>`;
    }
    if (explain) body += explainM(result, decimals);
    blocks.push(step(2, sumTitle('M', escapeHtml(m.pivot)), SENSE_HINT, body));
  }

  // 3) ΣV = 0
  {
    const v = steps.v;
    // Einzellasten wie eingegeben (length), Streckenlasten als Produkt q · l
    const shownV = (term) => (term.q !== undefined
      ? (term.half ? 0.5 : 1) * Math.abs(Number(length(term.q, decimals))) * Math.abs(Number(length(term.length, decimals)))
      : Math.abs(Number(length(term.value, decimals))));
    const items = [
      { sign: 1, body: mark('vu', texName(v.unknown)) },
      { sign: 1, body: mark('vk', texName(v.knownName)) },
      ...v.terms.map((term, i) => ({ sign: Math.sign(term.value) || 1, body: mark(`v:${i}`, term.q !== undefined ? `(${qProduct(term, decimals)})` : length(Math.abs(term.value), decimals)) })),
    ];
    let body = `<div class="sol-eq">${tex(equationTex('V', items))}</div>`;
    const known = v.known;
    const down = n(v.downward, decimals);
    const knownText = n(Math.abs(known), decimals);
    const vText = n(v.result, decimals);
    const vCalc = Number(down) + (known >= 0 ? -1 : 1) * Number(knownText);
    // Summe der Lasten mit den gezeigten Gliedern: geht sie nicht genau auf (Teillänge einer Last mit Vorzeichenwechsel,
    // mehr als drei Stellen), steht schon vor ihr „≈“
    const downCalc = -v.terms.reduce((sum, term) => sum + (Math.sign(term.value) || 1) * shownV(term), 0);
    body += `<div class="sol-eq">${tex(`${texName(v.unknown)} ${relation(downCalc, down)} ${down} ${known >= 0 ? '-' : '+'} ${knownText} ${relation(vCalc, vText)} ${vText}${unit('kN')}`)}</div>`;
    body += `<div class="sol-res">${tex(reactionTex(v.unknown, v.result, decimals))}</div>`;
    if (explain) body += explainNote(tr`Jetzt ist nur noch ${htmlName(v.unknown)} unbekannt: Alle senkrechten Kräfte zusammen ergeben null, nach oben positiv.`) + explainV(result, decimals);
    blocks.push(step(3, sumTitle('V'), AXIS_HINT.V, body));
  }

  // 4) Kontrolle
  {
    const c = steps.check;
    const ok = Math.abs(c.residual) < 1e-6;
    let body = `<div class="sol-eq">${tex(`\\Sigma M_{(${c.pivot})} = ${n(c.residual, Math.max(decimals, 2))}${unit('kNm')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div><p class="sol-note">${t('Momentensumme aller Kräfte und Lagerkräfte um das andere Lager.')}</p>`;
    if (explain) body += explainCheck(result, decimals);
    blocks.push(step(4, checkTitle(escapeHtml(c.pivot)), '', body));
  }

  blocks.push(...tailBlocks(result, forces, decimals, explain, 5, basis));
  return solutionHtml(result, decimals, withTerms(blocks, explain).join(''), approx);
}

// Lagerkräfte als Karten über dem Lösungsweg wie StatiCulator: je Lager Art, Kraft mit Pfeil (Index tiefgestellt wie in
// den Formeln, X-10), bei der Einspannung das Moment mit ↻/↺; jeder Wert bleibt zusammen (chip-val)
function summaryChips(result, decimals) {
  const summary = result.reactions.map((r) => {
    const pieces = [];
    // wie StatiCulator Web: A_x gehört zum Ergebnis von ΣH, auch wenn es 0 ist
    if (r.hasRx) pieces.push(`<span class="chip-val">${htmlName(`${r.name}_x`)} = ${fixed(Math.abs(r.Rx), decimals)} kN ${Math.abs(r.Rx) < 1e-9 ? '' : r.Rx > 0 ? '→' : '←'}</span>`);
    pieces.push(`<span class="chip-val">${htmlName(`${r.name}_z`)} = ${fixed(Math.abs(r.Rz), decimals)} kN ${Math.abs(r.Rz) < 1e-9 ? '' : r.Rz > 0 ? '↑' : '↓'}</span>`);
    if (r.hasM) pieces.push(`<span class="chip-val">${htmlName(`M_${r.name}`)} = ${fixed(Math.abs(r.M), decimals)} kNm ${Math.abs(r.M) < 1e-9 ? '' : senseHtml(r.M)}</span>`);
    const type = r.type === 'einspannung' ? t('Einspannung') : r.type === 'fest' ? t('Festlager') : t('Loslager');
    return `<div class="chip"><span class="chip-name">${escapeHtml(r.name)}</span><span>${escapeHtml(type)}</span><strong>${pieces.join(' · ')}</strong></div>`;
  });
  return `<div class="sol-summary">${summary.join('')}</div>`;
}

// Schnittgrössen und Biegelinie: gleich für alle Systeme
export function tailBlocks(result, forces, decimals, explain, number, basis = null) {
  const blocks = [];
  if (forces && forces.ok) {
    const rows = forces.events.map((e) => {
      const jumpV = Math.abs(e.vLeft - e.vRight) > 1e-9;
      const jumpM = Math.abs(e.mLeft - e.mRight) > 1e-9;
      const vText = jumpV ? `${label(e.vLeft, decimals)} / ${label(e.vRight, decimals)}` : label(e.vRight, decimals);
      const mText = jumpM ? `${label(e.mLeft, decimals)} / ${label(e.mRight, decimals)}` : label(e.mLeft, decimals);
      return `<tr><td class="num">${measure(e.x)}</td><td class="num">${vText}</td><td class="num">${mText}</td></tr>`;
    });
    const firstSupport = result.reactions.reduce((a, b) => (a.x <= b.x ? a : b));
    let body = '';
    const zeros = forces.zeroCrossings.filter((z) => z.inSegment || Math.abs(z.m) > 1e-9);
    if (zeros.length) {
      // Abstand ab dem nächsten Lager links (bei Durchlaufträgern ab dem Lager des Feldes)
      const sorted = [...result.reactions].sort((a, b) => a.x - b.x);
      body += '<ul class="sol-list">';
      for (const z of zeros) {
        const left = [...sorted].reverse().find((r) => r.x <= z.x + 1e-9) || firstSupport;
        const fromSupport = z.x - left.x;
        const where = Math.abs(fromSupport) < 1e-7
          ? tr`bei Lager ${escapeHtml(left.name)}`
          : fromSupport > 0
            ? tr`${measure(fromSupport)} m rechts von ${escapeHtml(left.name)}`
            : tr`${measure(-fromSupport)} m links von ${escapeHtml(left.name)}`;
        const what = z.inSegment ? tex('V = 0') : z.signChange ? t('V wechselt das Vorzeichen') : t('V springt auf 0');
        body += `<li>${tr`${what} bei x = ${measure(z.x)} m (${where}), ${tex(`M = ${n(z.m, decimals)}${unit('kNm')}`)}`}</li>`;
      }
      body += '</ul>';
    }
    // M_max und M_min je auf einer eigenen Zeile (wie StatiCulator SC2-6): Wert und Ort „(x = …)“ bleiben zusammen; nur
    // wenn ein Paar allein nicht in die Spalte passt, darf der Ort unter den Wert rutschen (\allowbreak)
    body += `<div class="sol-res">${tex(`M_{\\max} = ${n(forces.mMax.m, decimals)}${unit('kNm')}\\allowbreak\\ \\ (x = ${measure(forces.mMax.x)}\\,\\text{m})`)}</div>`;
    body += `<div class="sol-res">${tex(`M_{\\min} = ${n(forces.mMin.m, decimals)}${unit('kNm')}\\allowbreak\\ \\ (x = ${measure(forces.mMin.x)}\\,\\text{m})`)}</div>`;
    body += `<div class="sol-res">${tex(`V_{\\max} = ${n(forces.vMax.v, decimals)}${unit('kN')},\\qquad V_{\\min} = ${n(forces.vMin.v, decimals)}${unit('kN')}`)}</div>`;
    const clamps = forces.couples.filter((c) => c.clamp);
    if (clamps.length) {
      const list = clamps.map((c) => tr`${htmlName(c.label)} = ${fixed(Math.abs(c.c), decimals)} kNm ${senseHtml(c.c)} bei x = ${measure(c.x)} m`).join('; ');
      body += `<p class="sol-note">${clamps.length > 1
        ? tr`An den Einspannungen springt M jeweils um das Einspannmoment: ${list}. An den eingespannten Trägerenden ist M also nicht 0.`
        : tr`An der Einspannung springt M um das Einspannmoment: ${list}. Am eingespannten Trägerende ist M also nicht 0.`}</p>`;
    }
    body += `<details class="sol-details"><summary>${t('Werte an allen Stellen (links / rechts der Stelle)')}</summary><table class="sol-table"><thead><tr><th class="num">x [m]</th><th class="num">V [kN]</th><th class="num">M [kNm]</th></tr></thead><tbody>${rows.join('')}</tbody></table></details>`;
    if (explain) body += explainNote(t('Das grösste Moment liegt dort, wo die Querkraft V durch null geht oder ihr Vorzeichen wechselt. An Lagern und Einzellasten springt V um die Kraft.')) + explainForces(forces, zeros, decimals, result.reactions.map((r) => r.x));
    blocks.push(step(number, t_('Schnittgrössen'), t_('V positiv: Kräfte links vom Schnitt nach oben · M positiv: Zug unten'), body));
    const deflection = deflectionBlock(result, decimals, explain, basis);
    if (deflection) blocks.push(step(number + 1, t_('Biegelinie'), t_('w positiv nach unten'), deflection));
  } else if (forces && !forces.ok) {
    // forces.reason ist schon übersetzt (statik.js, internalForces)
    blocks.push(step(number, t_('Schnittgrössen'), '', `<p class="sol-note">${escapeHtml(forces.reason)}</p>`));
  }
  return blocks;
}

// Querschnittswerte (E, I, EI) mit eigener Stellenregel statt der Dezimalen der Kräfte: ab 100 ganze Zahl mit
// schmalem Tausenderabstand, darunter 3 gültige Stellen (TeX)
export function sectionTex(value) {
  if (!Number.isFinite(value)) return '–';
  const abs = Math.abs(value);
  if (abs >= 100) return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '\\,');
  if (abs === 0) return '0';
  return n(value, Math.min(6, Math.max(0, 2 - Math.floor(Math.log10(abs)))));
}

// Durchbiegung: grösster Wert und Stelle, EI – dieselbe Linie wie im Bild der Biegelinie. basis (app.js): gewähltes
// Profil der Bemessung (name, E in N/mm², I in cm⁴, EI, w, x, selfWeight) bzw. ohne name die Linie mit E und I der
// Karte „Träger“; ohne basis aus dem Rechenkern (E und I der Karte)
function deflectionBlock(result, decimals, explain, basis = null) {
  const core = result.core;
  if (!core || !(core.maxDeflection > 0)) return '';
  const xmin = Math.min(...result.resolved.axis.map((p) => p.x));
  const profile = basis && basis.name ? basis : null;
  const E = profile ? profile.E : core.model.E / 1000;
  const I = profile ? profile.I : core.model.I * 1e8;
  const EI = profile ? profile.EI : core.model.E * core.model.I;
  const x = basis && Number.isFinite(basis.x) ? basis.x : xmin + core.maxDeflectionPosition();
  const w = (basis && Number.isFinite(basis.w) ? basis.w : core.signedMaxDeflection) * 1000;
  const wd = Math.max(decimals, Math.abs(w) < 1 ? 3 : 2);
  // Einheitenfaktor sichtbar: 1 N/mm² · 1 cm⁴ = 10³ kN/m² · 10⁻⁸ m⁴ = 10⁻⁵ kNm² (Prüfrunde 12.12.)
  const plainTex = (text) => Number(String(text).replace(/\\,/g, ''));
  const eiCalc = plainTex(sectionTex(E)) * plainTex(sectionTex(I)) * 1e-5;
  let body = `<div class="sol-eq">${tex(`E \\cdot I = ${sectionTex(E)}${unit('N/mm^2')} \\cdot ${sectionTex(I)}${unit('cm^4')} = ${sectionTex(E)} \\cdot ${sectionTex(I)} \\cdot 10^{-5}${unit('kNm^2')} ${relation(eiCalc, sectionTex(EI).replace(/\\,/g, ''))} ${sectionTex(EI)}${unit('kNm^2')}`)}</div>`;
  body += `<div class="sol-res">${tex(`w_{\\max} = ${n(w, wd)}${unit('mm')}\\ \\ {(x = ${measure(x)}\\,\\text{m})}`)}</div>`;
  // Welches I? Mit eingeschalteter Bemessung das gewählte Profil (wie die Biegelinie im Bild), sonst die Karte „Träger“
  const source = !profile
    ? t('Mit E und I aus der Karte „Träger“, wie die Biegelinie im Bild.')
    : profile.selfWeight > 0
      ? tr`Mit dem gewählten Profil der Bemessung (${escapeHtml(profile.name)}) samt Eigengewicht g = ${fixed(profile.selfWeight, 3)} kN/m, wie die Biegelinie im Bild.`
      : tr`Mit dem gewählten Profil der Bemessung (${escapeHtml(profile.name)}), wie die Biegelinie im Bild.`;
  body += `<p class="sol-note">${source}</p>`;
  body += `<p class="sol-note">${t('Gerechnet mit dem Übertragungsverfahren (EI · w″ = −M, w = 0 an jedem Lager, an einer Einspannung auch w′ = 0).')}</p>`;
  if (explain) {
    body += why(t('Wie entsteht die Biegelinie?'), [
      t('Die Krümmung des Trägers ist M / (E · I): Wo das Moment gross ist, biegt er sich stark. Zweimal integriert ergibt das die Biegelinie w(x).'),
      t('Die Integrationskonstanten kommen aus den Lagern: An jedem Lager ist w = 0, an einer Einspannung zusätzlich die Neigung w′ = 0. Über einem Innenlager hat die Biegelinie keinen Knick.'),
      t('Beim Durchlaufträger hängen die Lagerkräfte selbst von der Biegelinie ab – deshalb braucht die Rechnung E · I, obwohl E und I in den Lagerkräften am Ende wegfallen, solange EI überall gleich ist.'),
    ]);
  }
  return body;
}

// Warnungen und Hinweise kommen schon übersetzt aus statik.js
// Meldung am Feld mit dem getippten Text und was zu tun ist (Prüfrunde 12.12., Abnahme): „Lager B: x ist keine gültige
// Zahl: „abc“ – Zahl in m eingeben.“, „Trägerlänge L fehlt – Zahl in m eingeben.“; eine Zahl mit falscher Einheit:
// „… ist keine gültige Zahl (Einheit passt nicht: erwartet cm⁴).“ raw: Text im Feld (null: kein Feld, z. B. in Node)
export function fieldMessage(text, raw, unit) {
  if (!text || raw === null || raw === undefined) return text;
  const head = text.replace(/\.$/, '');
  const typed = String(raw).trim();
  if (typed && readNumber(typed, unit).issue === 'unit') return `${head} (${numberIssue(typed, unit)}).`;
  if (typed && text.endsWith(`${t('ist keine gültige Zahl')}.`)) return tr`${head}: „${typed.length > 24 ? `${typed.slice(0, 23)}…` : typed}“ – Zahl in ${unit} eingeben.`;
  if (!typed && text.endsWith(`${t('fehlt')}.`)) return tr`${head} – Zahl in ${unit} eingeben.`;
  return text;
}

// Meldungen oben wie an den Feldern (Prüfrunde 12.12.). issues: Meldungen der Felder (app.js checkInputs), loadNames:
// Name jeder Last wie in der Tabelle.
// - Eine Last mit ungültiger Eingabe: statt „Wert oder Position fehlt“ die Meldung des Felds, mit der Folge „Die Last wird
//   nicht berücksichtigt.“ (sonst bleibt unbemerkt, dass ohne sie gerechnet wird)
// - Wert am Ende ungültig: Die Meldung des Felds steht auch oben (gerechnet wird gleichmässig)
// - Warnungen der Felder (zwei Lager fast aufeinander, aussergewöhnliche Werte) stehen auch oben
// - Träger E, I oder A ungültig: oben die genauere Meldung des Felds (z. B. falsche Einheit) statt „fehlt oder ist
//   nicht grösser als 0“
export function mergeMessages(result, issues, loadNames = []) {
  if (!result) return result;
  const replaced = new Map();
  for (const issue of issues) {
    if (issue.table !== 'load' || issue.level !== 'error' || !issue.text || issue.field === 'value2') continue;
    const name = loadNames[issue.index];
    // Wortlaut wie in statik.js (Einzellast bzw. Streckenlast)
    for (const generic of [tr`${name}: Wert oder Position fehlt, die Last wird nicht berücksichtigt.`, tr`${name}: Bereich oder Wert fehlt, die Last wird nicht berücksichtigt.`]) {
      if (!replaced.has(generic)) replaced.set(generic, tr`${issue.text} Die Last wird nicht berücksichtigt.`);
    }
  }
  const warnings = (result.warnings || []).map((w) => replaced.get(w) || w);
  for (const issue of issues) {
    const shown = issue.level === 'warn' || (issue.table === 'load' && issue.field === 'value2' && issue.level === 'error');
    if (shown && issue.text && !warnings.includes(issue.text)) warnings.push(issue.text);
  }
  let error = result.error;
  if (!result.ok && error) {
    const field = ['E', 'I', 'A'].find((name) => error === tr`Träger: ${name} fehlt oder ist nicht grösser als 0 – Wert in der Karte „Träger“ eintragen.`);
    const issue = field && issues.find((i) => i.table === 'beam' && i.field === field && i.level === 'error' && i.text);
    if (issue) error = issue.text;
  }
  return { ...result, warnings, error };
}

export function renderMessages(result) {
  if (!result) return '';
  const items = [];
  for (const w of result.warnings || []) items.push(`<li class="warn">${escapeHtml(w)}</li>`);
  for (const note of result.notes || []) items.push(`<li class="note">${escapeHtml(note)}</li>`);
  return items.length ? `<ul class="messages">${items.join('')}</ul>` : '';
}

// Für die Reaktionen in der Kopfzeile (ohne KaTeX).
export function reactionText(result, decimals = 2) {
  if (!result || !result.ok) return '';
  return result.reactions
    .map((r) => {
      const parts = [];
      if (r.hasRx && Math.abs(r.Rx) > 1e-9) parts.push(`${r.name}x ${fixed(Math.abs(r.Rx), decimals)} kN ${r.Rx > 0 ? '→' : '←'}`);
      parts.push(`${r.name}z ${fixed(Math.abs(r.Rz), decimals)} kN ${Math.abs(r.Rz) < 1e-9 ? '' : r.Rz > 0 ? '↑' : '↓'}`);
      return parts.join(', ');
    })
    .join(' | ');
}
