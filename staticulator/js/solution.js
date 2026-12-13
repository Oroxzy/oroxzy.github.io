// Lösungsweg im Stil der Musterlösungen (ΣH = 0, ΣM = 0 (DP), ΣV = 0, Kontrolle).
import { fixed, label, measure, escapeHtml, texName, htmlName, length } from '../shared/format.js';
import {
  tex, unit, step, why, relation, listText, roundingNote, approxMark,
  sumTitle, checkTitle, AXIS_HINT, SENSE_HINT, NO_HORIZONTAL, senseHtml, senseTex, turn, momentTerm, signedSum,
  equationTex, reactionTex, pivotSwitch,
} from '../shared/steps.js';
import { t, t_, tr } from '../shared/i18n.js';
import { termsBox } from '../shared/design-terms.js';

// Bausteine aus shared/steps.js, hier weitergereicht (andere Module holen sie aus solution.js)
export { tex, unit, step, why };

// Gleichgewicht nach dem gemeinsamen Baustein in shared/steps.js (Prüfrunde 2, X-4): Titel „ΣH = 0“, Glieder der
// Momentensumme mit Einheiten und ↻/↺, Lagerkräfte immer mit Einheit, Drehpunkt-Knöpfe im Schritt

// Zahl für TeX mit echtem Minus.
function n(value, decimals) {
  return fixed(value, decimals);
}

// Resultierende einer Streckenlast als Produkt: Rechteck (q · l), Dreieck einer Trapezlast (½ · Δq · l). Wert und Länge
// ohne Informationsverlust (1.75 bleibt 1.75 auch bei einer Dezimale), sonst ergibt das Produkt nicht die Resultierende.
// withUnits: „10.00 kN/m · 4.00 m“ (Glied der Momentensumme)
function qProduct(term, decimals, withUnits = false) {
  const q = `${length(term.q, decimals)}${withUnits ? unit('kN/m') : ''}`;
  const l = `${length(term.length, decimals)}${withUnits ? unit('m') : ''}`;
  return term.half ? `\\tfrac{1}{2} \\cdot ${q} \\cdot ${l}` : `${q} \\cdot ${l}`;
}

// Teil einer Trapezlast als Text: „q1 (Rechteck)“ bzw. „q1 (Dreieck)“
function qLabel(term) {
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

// Glied der Momentensumme mit Einheiten: „10.00 kN · 2.00 m“, Streckenlast „(10.00 kN/m · 4.00 m) · 2.00 m“
function momentBody(term, decimals) {
  if (term.kind === 'q') return momentTerm(`(${qProduct(term, decimals, true)})`, length(term.lever, decimals), '');
  return momentTerm(forceText(term, decimals), length(term.lever, decimals));
}

// Betrag einer Kraft so, wie sie in der Zeile steht (Zahl bzw. Produkt q · l), für relation()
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

// Summe der Momentenglieder Kraft · Hebelarm mit den gezeigten Zahlen (Vorzeichen: im Uhrzeigersinn positiv)
function shownMomentSum(terms, decimals) {
  return terms.reduce((sum, t) => sum + Math.sign(t.moment) * shownForce(t, decimals) * Number(length(t.lever, decimals)), 0);
}

// Glied für den Hover markieren: data-term="…" (siehe app.js)
const mark = (key, body) => `\\htmlData{term=${key}}{${body}}`;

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
          ? tr`Die Horizontallasten ergeben zusammen ${label(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${label(Math.abs(h.result), decimals)} kN nach rechts wirken.`
          : tr`Die Horizontallasten ergeben zusammen ${label(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${label(Math.abs(h.result), decimals)} kN nach links wirken.`
        : t('Ohne Horizontallasten ist sie sofort 0.')));
  } else if (h.terms.length) {
    paragraphs.push(tr`Kein Lager nimmt waagrechte Kräfte auf (${rollers.length} Loslager). Das geht nur, weil sich die Horizontallasten gegenseitig aufheben.`);
  } else {
    paragraphs.push(fixedSupports.length
      ? tr`Es wirken keine waagrechten Lasten, das Festlager ${escapeHtml(fixedSupports[0].name)} muss also waagrecht nichts aufnehmen.`
      : t('Es wirken keine waagrechten Lasten.'));
  }
  paragraphs.push(t('<i>Warum nicht mit ΣV anfangen?</i> In ΣV stehen beide senkrechten Lagerkräfte – zwei Unbekannte in einer Gleichung lassen sich nicht lösen.'));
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
    tr`Um den Drehpunkt <b>${escapeHtml(m.pivot)}</b> erzeugt die Lagerkraft in ${escapeHtml(m.pivot)} kein Moment – ihr Hebelarm ist 0. So bleibt in ΣM = 0 nur <b>${htmlName(m.unknown)}</b> als Unbekannte.`,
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
    // zusammen 0 (keine senkrechte Last oder sie heben sich auf): ohne Richtung (Prüfrunde 12.12.)
    Number(fixed(Math.abs(v.downward), decimals)) === 0
      ? t('Nach oben positiv, Lasten nach unten also negativ. Die senkrechten Lasten ergeben zusammen 0 kN.')
      : v.downward >= 0
      ? tr`Nach oben positiv, Lasten nach unten also negativ. Die senkrechten Lasten ergeben zusammen ${fixed(Math.abs(v.downward), decimals)} kN nach unten.`
      : tr`Nach oben positiv, Lasten nach unten also negativ. Die senkrechten Lasten ergeben zusammen ${fixed(Math.abs(v.downward), decimals)} kN nach oben.`,
    t('Kommt eine Lagerkraft negativ heraus, zeigt sie nach unten: Das Lager hält den Träger fest, zum Beispiel bei einem langen Kragarm.'),
  ]);
}

function explainCheck(result, decimals) {
  const c = result.steps.check;
  const ok = Math.abs(c.residual) < 1e-6;
  return why(t('Wozu die Kontrolle?'), [
    tr`Zur Kontrolle bildet man ΣM um den <b>anderen</b> Punkt ${escapeHtml(c.pivot)} – jetzt mit allen Lasten und beiden Lagerkräften. Diese Gleichung wurde zum Rechnen nicht benutzt, sie prüft also wirklich.`,
    ok
      ? tr`Hier kommt ${label(c.residual, Math.max(decimals, 2))} kNm heraus: Die Lagerkräfte stimmen.`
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
      // „bei x = 2.40 m, 3.00 m und 4.83 m“ (die Vorlage setzt das letzte „m“)
      ? tr`Wo V das Vorzeichen wechselt – hier bei x = ${listText(zeros.map((z, i) => (i < zeros.length - 1 ? `${measure(z.x)} m` : measure(z.x))))} m –, hat M ein Extremum, denn die Steigung von M ist V (dM/dx = V).`
      : t('V wechselt innerhalb eines Feldes nicht das Vorzeichen; das grösste Moment liegt dann an einer Last oder einem Lager.'),
    // label: negative Werte mit echtem Minus „−“ wie in der übrigen Ausgabe
    tr`M<sub>max</sub> = ${label(forces.mMax.m, decimals)} kNm bei x = ${measure(forces.mMax.x)} m`
      + (Math.abs(forces.mMin.m) > 1e-9 ? `${tr`, M<sub>min</sub> = ${label(forces.mMin.m, decimals)} kNm bei x = ${measure(forces.mMin.x)} m`}${cantilever ? t(' (beim Kragarm meist das Stützmoment über dem Lager)') : ''}.` : '.'),
    couples
      ? t('An einem freien Trägerende ist M = 0. Wo ein Einzelmoment angreift (Stiel, Horizontalkraft mit Hebelarm), springt M um diesen Betrag – auch am Trägerende.')
      : t('An einem freien Trägerende und an einem Lager am Trägerende ist M = 0: Dort kann kein Moment aufgenommen werden.'),
  ]);
}

// Modulebene: deutsch (nur markiert); renderSolution gibt den Text mit t() aus
const BLOCKED_TEXT = t_('Noch kein Lösungsweg: zuerst die rote Meldung oben beheben.');
// Ohne Lasten (SC2-21): eine Zeile mit dem nächsten Schritt statt fünf Schritten mit Nullen
// Erklärsatz, nur in der Stufe „Erklärt“ (die Stufen „Übersicht“ und „Prüfung“ bleiben, wie sie sind)
const note = (html) => `<p class="sol-note">${html}</p>`;

const NO_LOADS_TEXT = t_('Noch keine Lasten – unten links „+ Einzellast“ oder „+ Streckenlast“.');
export const SOLUTION_BLOCKED = `<p class="sol-blocked">${BLOCKED_TEXT}</p>`;

export function renderSolution(result, forces, decimals = 2, options = {}) {
  const explain = !!options.explain;
  if (!result) return '';
  const blocks = [];

  // Nicht lösbar: Die rote Meldung steht schon oben in der Ergebniskarte, hier nicht noch einmal
  if (!result.ok) return `<p class="sol-blocked">${t(BLOCKED_TEXT)}</p>`;
  // Ohne Lasten: eine Zeile statt fünf Schritten mit Nullen (Prüfrunde 2, SC2-21)
  if (!hasLoads(result)) return `<p class="sol-blocked">${t(NO_LOADS_TEXT)}</p>`;

  const { steps } = result;
  // Markierung für den Hinweis zu „≈“: zählt jedes „≈“, das relation() ab hier liefert
  const approx = approxMark();
  // Stufe „Erklärt“: Box „Begriffe“ mit den neuen Formelzeichen jedes Schritts (shared/design-terms.js)
  const termsSeen = new Set();
  const terms = (body) => termsBox(body, termsSeen);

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
    if (explain) body += terms(body) + explainH(result, decimals);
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
    const rows = m.terms.map((term, i) => {
      const dirArrow = { up: '↑', down: '↓', right: '→', left: '←' }[term.dir] || '';
      const what = term.kind === 'q' ? `${qLabel(term)} = ${term.half ? '½ · ' : ''}${length(term.q, decimals)} kN/m · ${length(term.length, decimals)} m` : htmlName(term.label);
      const sense = term.lever < 1e-9 || Math.abs(term.moment) < 1e-12 ? '–' : senseHtml(term.moment);
      return `<tr data-term="m:${i}"><td>${what}</td><td class="num">${term.kind === 'q' ? label(term.force, decimals) : forceText(term, decimals)} kN ${dirArrow}</td><td class="num">${length(term.lever, decimals)} m</td><td class="c">${sense}</td><td class="num">${label(term.moment, decimals)}</td></tr>`;
    });
    // Summe: „≈“ davor, wenn die gezeigten (gerundeten) Zeilen zusammen nicht die gezeigte Summe ergeben (Prüfrunde 12.12.,
    // R-B9: Übung 5 bei einer Dezimale −350.1 gegen −350.0)
    const rowSum = m.terms.reduce((sum, term) => sum + Number(fixed(term.moment, decimals)), 0);
    const sumSign = fixed(rowSum, decimals) === fixed(m.known, decimals) ? '' : '≈ ';
    const unknownRow = `<tr class="unknown" data-term="mu"><td>${tr`${htmlName(m.unknown)} (gesucht)`}</td><td class="num">?</td><td class="num">${length(m.unknownLever, decimals)} m</td><td class="c">${senseHtml(m.unknownSense)}</td><td class="num">${m.unknownSense > 0 ? '+' : '−'}${length(m.unknownLever, decimals)} · ${htmlName(m.unknown)}</td></tr>`;
    body += `<details class="sol-details"><summary>${t('Glieder der Momentensumme (Kraft · Hebelarm)')}</summary><table class="sol-table"><thead><tr><th>${t('Kraft')}</th><th class="num">${t('Betrag')}</th><th class="num">${t('Hebelarm')}</th><th class="c">${t('Drehsinn')}</th><th class="num">${t('Moment [kNm]')}</th></tr></thead><tbody>${unknownRow}${rows.join('')}<tr class="sum"><td colspan="4">${t('Summe der bekannten Glieder')}</td><td class="num">${sumSign}${label(m.known, decimals)}</td></tr></tbody></table></details>`;
    if (zeroLever.length) {
      body += `<p class="sol-note">${tr`Hebelarm 0 (Wirkungslinie durch den Drehpunkt): ${zeroLever.map((term) => qLabel(term)).join(', ')}.`}</p>`;
    }
    if (explain) body += terms(body) + explainM(result, decimals);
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
    if (explain) body += note(tr`Jetzt ist nur noch ${htmlName(v.unknown)} unbekannt: Alle senkrechten Kräfte zusammen ergeben null, nach oben positiv.`) + terms(body) + explainV(result, decimals);
    blocks.push(step(3, sumTitle('V'), AXIS_HINT.V, body));
  }

  // 4) Kontrolle
  {
    const c = steps.check;
    const ok = Math.abs(c.residual) < 1e-6;
    let body = `<div class="sol-eq">${tex(`\\Sigma M_{(${c.pivot})} = ${n(c.residual, Math.max(decimals, 2))}${unit('kNm')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div><p class="sol-note">${t('Momentensumme aller Kräfte und Lagerkräfte um das andere Lager.')}</p>`;
    // Begriffe auch hier (ΣM wie in Schritt 2): jeder Schritt in „Erklärt“ hat Satz und Begriffe (Prüfrunde 12.12., X8)
    if (explain) body += termsBox(body, new Set()) + explainCheck(result, decimals);
    blocks.push(step(4, checkTitle(escapeHtml(c.pivot)), '', body));
  }

  // 5) Schnittgrössen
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
      // Abstand ab dem nächsten Lager links (wie BeamSmith Web; genau auf einem Lager „bei Lager B“)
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
    // M_max und M_min je auf einer eigenen Zeile (Prüfrunde 2, SC2-6): Wert und Ort „(x = …)“ bleiben zusammen; nur
    // wenn ein Paar allein nicht in die Spalte passt, darf der Ort unter den Wert rutschen (\allowbreak)
    body += `<div class="sol-res">${tex(`M_{\\max} = ${n(forces.mMax.m, decimals)}${unit('kNm')}\\allowbreak\\ \\ (x = ${measure(forces.mMax.x)}\\,\\text{m})`)}</div>`;
    body += `<div class="sol-res">${tex(`M_{\\min} = ${n(forces.mMin.m, decimals)}${unit('kNm')}\\allowbreak\\ \\ (x = ${measure(forces.mMin.x)}\\,\\text{m})`)}</div>`;
    body += `<div class="sol-res">${tex(`V_{\\max} = ${n(forces.vMax.v, decimals)}${unit('kN')},\\qquad V_{\\min} = ${n(forces.vMin.v, decimals)}${unit('kN')}`)}</div>`;
    if (forces.couples.length) {
      body += `<p class="sol-note">${tr`Kräfte neben der Trägerachse (Stiel, Konsole, Stütze) wirken auf den Träger als Einzelmoment (Kraft · Abstand): ${forces.couples.map((c) => tr`${htmlName(c.label)}: ${label(c.c, decimals)} kNm bei x = ${measure(c.x)} m`).join('; ')}.`}</p>`;
    }
    body += `<details class="sol-details"><summary>${t('Werte an allen Stellen (links / rechts der Stelle)')}</summary><table class="sol-table"><thead><tr><th class="num">x [m]</th><th class="num">V [kN]</th><th class="num">M [kNm]</th></tr></thead><tbody>${rows.join('')}</tbody></table></details>`;
    if (explain) body += note(t('Das grösste Moment liegt dort, wo die Querkraft V durch null geht oder ihr Vorzeichen wechselt. An Lagern und Einzellasten springt V um die Kraft.')) + terms(body) + explainForces(forces, zeros, decimals, result.reactions.map((r) => r.x));
    blocks.push(step(5, t_('Schnittgrössen'), t_('V positiv: Kräfte links vom Schnitt nach oben · M positiv: Zug unten'), body));
  } else if (forces && !forces.ok) {
    // forces.reason ist schon übersetzt (statik.js, internalForces)
    blocks.push(step(5, t_('Schnittgrössen'), '', `<p class="sol-note">${escapeHtml(forces.reason)}</p>`));
  }

  // Lagerkräfte als Karten, Index tiefgestellt wie im Lösungsweg (A<sub>z</sub>, X-10); Lagerart kurz (X-9)
  const summary = result.reactions.map((r) => {
    const pieces = [];
    if (r.hasRx) pieces.push(`<span class="chip-val">${escapeHtml(r.name)}<sub>x</sub> = ${fixed(Math.abs(r.Rx), decimals)} kN ${Math.abs(r.Rx) < 1e-9 ? '' : r.Rx > 0 ? '→' : '←'}</span>`);
    pieces.push(`<span class="chip-val">${escapeHtml(r.name)}<sub>z</sub> = ${fixed(Math.abs(r.Rz), decimals)} kN ${Math.abs(r.Rz) < 1e-9 ? '' : r.Rz > 0 ? '↑' : '↓'}</span>`);
    return `<div class="chip"><span class="chip-name">${escapeHtml(r.name)}</span><span>${escapeHtml(r.type === 'fest' ? t('Festlager') : t('Loslager'))}</span><strong>${pieces.join(' · ')}</strong></div>`;
  });

  const stepsHtml = blocks.join('');
  // Gemeinsamer Hinweis zu „≈“ unter dem Kopf, nur wenn im Lösungsweg ein „≈“ aus relation() steht (ein „≈“ in den
  // „Warum?“-Kästen zählt nicht)
  return `${roundingNote(approx)}<div class="sol-summary">${summary.join('')}</div>${stepsHtml}`;
}

// Mindestens eine Last (Einzellast oder Streckenlast) im System; exportiert für die App (Flächen ohne Lasten ausblenden, SC2-21)
export function hasLoads(result) {
  const resolved = result.resolved || {};
  return (resolved.points || []).length + (resolved.qloads || []).length > 0;
}

// Warnungen und Hinweise kommen schon übersetzt aus statik.js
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
