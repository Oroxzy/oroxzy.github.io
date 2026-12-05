// Lösungsweg im Stil der Musterlösungen (ΣH = 0, ΣM = 0 (DP), ΣV = 0, Kontrolle).
import { fixed, label, measure, escapeHtml, texName, htmlName, length } from '../shared/format.js';
import { tex, unit, step, why, relation, listText } from '../shared/steps.js';
import { cantileverBlocks, continuousBlocks } from './solution-continuous.js';
import { t, t_, tr } from '../shared/i18n.js';

// Bausteine aus shared/steps.js, hier weitergereicht (andere Module holen sie aus solution.js)
export { tex, unit, step, why, relation };

export const CW_COLOR = '#1d4ed8';
export const CCW_COLOR = '#c2410c';
const ROTATE_CW = `{\\color{${CW_COLOR}}\\curvearrowright}`;
const ROTATE_CCW = `{\\color{${CCW_COLOR}}\\curvearrowleft}`;
const arrowTex = { up: '\\uparrow', down: '\\downarrow', right: '\\rightarrow', left: '\\leftarrow' };

// Zahl für TeX mit echtem Minus.
export function n(value, decimals) {
  return fixed(value, decimals);
}

// Glieder mit Vorzeichen zu einer Summe verbinden: [+a, -b] → "a - b".
export function joinSigned(items) {
  let out = '';
  items.forEach((item, index) => {
    const negative = item.sign < 0;
    if (index === 0) out += negative ? `-${item.body}` : item.body;
    else out += negative ? ` - ${item.body}` : ` + ${item.body}`;
  });
  return out || '0';
}

export function resultLine(name, value, decimals, positiveDir, negativeDir, unitText = 'kN') {
  const dir = value >= 0 ? positiveDir : negativeDir;
  const magnitude = Math.abs(value);
  const zero = Math.abs(value) < 0.5 * Math.pow(10, -decimals);
  if (zero) return `\\underline{\\underline{${texName(name)} = 0${unit(unitText)}}}`;
  if (value >= 0) return `\\underline{\\underline{${texName(name)} = ${n(magnitude, decimals)}${unit(unitText)}\\ ${arrowTex[dir]}}}`;
  return `${texName(name)} = ${n(value, decimals)}${unit(unitText)}\\ \\Rightarrow\\ \\underline{\\underline{${n(magnitude, decimals)}${unit(unitText)}\\ ${arrowTex[dir]}}}`;
}

// Resultierende einer Streckenlast als Produkt: Rechteck (q · l), Dreieck einer Trapezlast (½ · Δq · l). Wert und Länge
// ohne Informationsverlust (1.75 bleibt 1.75 auch bei einer Dezimale), sonst ergibt das Produkt nicht die Resultierende
export function qProduct(term, decimals) {
  return term.half
    ? `\\tfrac{1}{2} \\cdot ${length(term.q, decimals)} \\cdot ${length(term.length, decimals)}`
    : `${length(term.q, decimals)} \\cdot ${length(term.length, decimals)}`;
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

export function forceBody(term, decimals) {
  if (term.kind === 'q') return `(${qProduct(term, decimals)})`;
  return n(term.force, decimals);
}

// Betrag einer Kraft so, wie sie in der Zeile steht (gerundete Zahl bzw. Produkt q · l), für relation()
export function shownForce(term, decimals) {
  if (term.kind === 'q') return (term.half ? 0.5 : 1) * Math.abs(Number(length(term.q, decimals))) * Math.abs(Number(length(term.length, decimals)));
  return Math.abs(Number(n(term.force, decimals)));
}

// Summe der Momentenglieder Kraft · Hebelarm mit den gezeigten Zahlen (Vorzeichen: im Uhrzeigersinn positiv)
export function shownMomentSum(terms, decimals) {
  return terms.reduce((sum, t) => sum + Math.sign(t.moment) * shownForce(t, decimals) * Number(length(t.lever, decimals)), 0);
}

// Glied für den Hover markieren: data-term="…" (siehe app.js)
export const mark = (key, body) => `\\htmlData{term=${key}}{${body}}`;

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
      ? tr`Waagrecht kann nur das Gelenklager <b>${escapeHtml(h.supportName)}</b> eine Kraft aufnehmen (${htmlName(h.unknown)}). Das Rollenlager <b>${escapeHtml(roller.name)}</b> rollt waagrecht weg und überträgt nur senkrechte Kräfte.`
      : tr`Hier sind beide Lager Gelenklager: Waagrecht könnten beide eine Kraft aufnehmen, das ist mit den drei Gleichgewichtsbedingungen nicht eindeutig. Vereinfachend wird die ganze Horizontalkraft dem Lager <b>${escapeHtml(h.supportName)}</b> zugewiesen (${htmlName(h.unknown)}).`);
    paragraphs.push(t('Darum steht in ΣH = 0 nur <b>eine</b> Unbekannte – diese Gleichung löst man zuerst. ')
      + (h.terms.length
        ? h.result >= 0
          ? tr`Die Horizontallasten ergeben zusammen ${fixed(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${fixed(Math.abs(h.result), decimals)} kN nach rechts wirken.`
          : tr`Die Horizontallasten ergeben zusammen ${fixed(sumH, decimals)} kN (nach rechts positiv), also muss ${htmlName(h.unknown)} = ${fixed(Math.abs(h.result), decimals)} kN nach links wirken.`
        : t('Ohne Horizontallasten ist sie sofort 0.')));
  } else if (h.terms.length) {
    paragraphs.push(tr`Kein Lager nimmt waagrechte Kräfte auf (${rollers.length} Rollenlager). Das geht nur, weil sich die Horizontallasten gegenseitig aufheben.`);
  } else {
    paragraphs.push(fixedSupports.length
      ? tr`Es wirken keine waagrechten Lasten, das Gelenklager ${escapeHtml(fixedSupports[0].name)} muss also waagrecht nichts aufnehmen.`
      : t('Es wirken keine waagrechten Lasten.'));
  }
  paragraphs.push(t('<i>Warum nicht mit ΣV anfangen?</i> In ΣV stehen beide senkrechten Reaktionen – zwei Unbekannte in einer Gleichung lassen sich nicht lösen.'));
  return why(t('Warum zuerst ΣH?'), paragraphs);
}

function explainM(result, decimals) {
  const m = result.steps.m;
  const other = m.unknown.split('_')[0];
  const qTerms = m.terms.filter((t) => t.kind === 'q');
  const qList = qTerms.map((term) => tr`${qLabel(term)}: ${term.half ? '½ · ' : ''}${fixed(term.q, decimals)} kN/m · ${length(term.length, decimals)} m = ${fixed(term.force, decimals)} kN bei x = ${measure(term.x)} m`).join('; ');
  return why(tr`Warum um Lager ${escapeHtml(m.pivot)}?`, [
    tr`Um den Drehpunkt <b>${escapeHtml(m.pivot)}</b> dreht die Reaktion in ${escapeHtml(m.pivot)} nicht – ihr Hebelarm ist 0. So bleibt in ΣM = 0 nur <b>${htmlName(m.unknown)}</b> als Unbekannte.`,
    tr`Hebelarm = senkrechter Abstand der Wirkungslinie zum Drehpunkt, bei den senkrechten Lasten also der waagrechte Abstand. ${htmlName(m.unknown)} hat hier den Hebelarm ${length(m.unknownLever, decimals)} m.`,
    qTerms.length
      ? qTerms.some((term) => term.part)
        ? tr`Eine Streckenlast ersetzt man durch ihre Resultierende R = q · l in ihrer Mitte; eine Trapezlast teilt man in ein Rechteck (kleinerer Wert, R in der Mitte) und ein Dreieck (Differenz Δq, R = ½ · Δq · l im Drittelspunkt auf der Seite des grösseren Werts): ${qList}.`
        : tr`Eine Streckenlast ersetzt man durch ihre Resultierende R = q · l in ihrer Mitte: ${qList}.`
      : '',
    t('Vorzeichen: im Uhrzeigersinn <span class="cw">↷</span> positiv, dagegen <span class="ccw">↶</span> negativ. <span class="no-print"><b>Fahre mit der Maus über ein Glied</b> (auf dem Handy: antippen) – die Skizze zeigt dann die Kraft und ihren Hebelarm.</span>'),
    tr`<i>Warum nicht um ${escapeHtml(other)}?</i> Geht genauso – dann rechnet man zuerst ${escapeHtml(m.pivot)}<sub>z</sub> aus. Man wählt einen Punkt, durch den möglichst viele unbekannte Kräfte gehen. `
      + t('<i>Typische Fehler:</i> Streckenlast am Rand statt in ihrer Mitte angesetzt, Hebelarm vom falschen Punkt aus gemessen.'),
  ]);
}

function explainV(result, decimals) {
  const v = result.steps.v;
  return why(t('Warum jetzt ΣV?'), [
    tr`Nach ΣM ist ${htmlName(v.knownName)} = ${fixed(v.known, decimals)} kN bekannt. In ΣV = 0 fehlt jetzt nur noch <b>${htmlName(v.unknown)}</b>.`,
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

export function explainForces(forces, zeros, decimals, supportsX = []) {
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
    couples
      ? t('An einem freien Trägerende und an einem Gelenk- oder Rollenlager am Trägerende ist M = 0. Eine Einspannung nimmt dagegen ein Moment auf: Dort ist M gleich dem Einspannmoment, meist negativ (Zug oben).')
      : t('An einem freien Trägerende und an einem Lager am Trägerende ist M = 0: Dort kann kein Moment aufgenommen werden.'),
    supportsX.length > 2
      ? t('Über den Innenlagern eines Durchlaufträgers ist M meist negativ (Stützmoment, Zug oben); dort springt V um die Lagerkraft. Im Feld dazwischen liegt das positive Feldmoment.')
      : '',
  ]);
}

const BLOCKED_TEXT = t_('Noch kein Lösungsweg: zuerst die rote Meldung oben beheben.');
export const SOLUTION_BLOCKED = `<p class="sol-blocked">${BLOCKED_TEXT}</p>`;

// options.deflection: Grundlage der Biegelinie wie im Bild (app.js deflectionInfo: gewähltes Profil der Bemessung oder
// E und I der Karte „Träger“); ohne Angabe E und I des Rechenkerns
export function renderSolution(result, forces, decimals = 2, options = {}) {
  const explain = !!options.explain;
  const basis = options.deflection || null;
  if (!result) return '';
  const blocks = [];

  // Nicht lösbar: Die rote Meldung steht schon oben in der Ergebniskarte, hier nicht noch einmal
  if (!result.ok) return `<p class="sol-blocked">${t(BLOCKED_TEXT)}</p>`;
  // Kragarm mit Einspannung und statisch unbestimmte Systeme: eigener Lösungsweg (solution-continuous.js)
  if (result.kind === 'cantilever') return `${summaryChips(result, decimals)}${cantileverBlocks(result, decimals, explain).join('')}${tailBlocks(result, forces, decimals, explain, 4, basis).join('')}`;
  if (result.kind === 'continuous') {
    const blocks = continuousBlocks(result, decimals, explain);
    return `${summaryChips(result, decimals)}${blocks.join('')}${tailBlocks(result, forces, decimals, explain, blocks.length + 1, basis).join('')}`;
  }

  const { steps } = result;

  // 1) ΣH = 0
  {
    const h = steps.h;
    let body = '';
    if (!h.unknown && h.terms.length) {
      // kein Lager nimmt H auf, die Horizontalkräfte heben sich aber auf
      const terms = h.terms.map((t) => ({ sign: Math.sign(t.value) || 1, body: n(Math.abs(t.value), decimals) }));
      body = `<div class="sol-eq">${tex(`\\sum H = ${joinSigned(terms)} = 0\\ \\checkmark`)}</div><p class="sol-note">${t('Die Horizontalkräfte heben sich gegenseitig auf.')}</p>`;
    } else if (!h.unknown) {
      body = `<div class="sol-eq">${tex(`\\sum H = 0:\\quad \\text{${t('keine Horizontalkräfte')}}`)}</div>`;
    } else {
      const terms = [{ sign: 1, body: mark('hu', texName(h.unknown)) }, ...h.terms.map((t, i) => ({ sign: Math.sign(t.value) || 1, body: mark(`h:${i}`, n(Math.abs(t.value), decimals)) }))];
      body += `<div class="sol-eq">${tex(`\\sum H = 0:\\quad ${joinSigned(terms)} = 0`)}</div>`;
      if (!h.terms.length) body += `<p class="sol-note">${t('Keine Horizontalkräfte vorhanden.')}</p>`;
      body += `<div class="sol-res">${tex(resultLine(h.unknown, h.result, decimals, 'right', 'left'))}</div>`;
    }
    if (explain) body += explainH(result, decimals);
    blocks.push(step(1, 'Σ H = 0', t_('Kräfte nach rechts positiv'), body));
  }

  // 2) ΣM = 0 um den Drehpunkt
  {
    const m = steps.m;
    const zeroLever = m.terms.filter((t) => t.lever < 1e-9);
    const active = m.terms.filter((t) => t.lever >= 1e-9 && Math.abs(t.moment) > 1e-12);
    // Jedes Glied mit gut sichtbarem Drehpfeil davor und in der Farbe seines Drehsinns:
    // blau ↷ im Uhrzeigersinn, orange ↶ dagegen.
    const turn = (sign, body) => `{\\color{${sign > 0 ? CW_COLOR : CCW_COLOR}}${sign > 0 ? '\\curvearrowright' : '\\curvearrowleft'}\\, ${body}}`;
    const unknownItem = { sign: m.unknownSense, body: mark('mu', turn(m.unknownSense, `${texName(m.unknown)} \\cdot ${length(m.unknownLever, decimals)}`)) };
    const items = [unknownItem, ...m.terms
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => active.includes(t))
      .map(({ t, i }) => ({ sign: Math.sign(t.moment), body: mark(`m:${i}`, turn(Math.sign(t.moment), `${forceBody(t, decimals)} \\cdot ${length(t.lever, decimals)}`)) }))];
    // Drehpunkt direkt hier umschalten; die Rechnung folgt sofort.
    const pivotButtons = (result.reactions || [])
      .map((r) => `<button type="button" data-pivot="${escapeHtml(r.name)}" class="${r.name === m.pivot ? 'on' : ''}" aria-pressed="${r.name === m.pivot}">${tr`Lager ${escapeHtml(r.name)}`}</button>`)
      .join('');
    let body = `<div class="pivot-switch" role="group" aria-label="${t('Drehpunkt wählen')}">${t('Drehpunkt:')}${pivotButtons}</div>`;
    body += `<div class="sol-eq">${tex(`\\sum M_{(${m.pivot})} = 0:\\quad ${joinSigned(items)} = 0`)}</div>`;
    if (Math.abs(m.known) > 1e-9) {
      const knownTurn = m.known > 0 ? ROTATE_CW : ROTATE_CCW;
      const knownText = m.known > 0 ? t('im Uhrzeigersinn') : t('gegen den Uhrzeigersinn');
      body += `<p class="sol-note">${tr`Resultierendes Moment der bekannten Kräfte um ${escapeHtml(m.pivot)}: ${tex(`${n(Math.abs(m.known), decimals)}${unit('kNm')}\\ ${knownTurn}`)} (${knownText}). ${htmlName(m.unknown)} muss es mit Gegendrehung ausgleichen.`}</p>`;
    }
    const rhs = -m.known * m.unknownSense;
    const rhsText = n(rhs, decimals);
    body += `<div class="sol-eq">${tex(`${texName(m.unknown)} \\cdot ${length(m.unknownLever, decimals)} ${relation(-shownMomentSum(active, decimals) * m.unknownSense, rhsText)} ${rhsText}${unit('kNm')}`)}</div>`;
    body += `<div class="sol-res">${tex(resultLine(m.unknown, m.result, decimals, 'up', 'down'))}</div>`;

    // Gliedertabelle
    const rows = m.terms.map((t, i) => {
      const dirArrow = { up: '↑', down: '↓', right: '→', left: '←' }[t.dir] || '';
      const what = t.kind === 'q' ? `${qLabel(t)} = ${t.half ? '½ · ' : ''}${fixed(t.q, decimals)} kN/m · ${length(t.length, decimals)} m` : htmlName(t.label);
      const sense = t.lever < 1e-9 || Math.abs(t.moment) < 1e-12 ? '–' : t.moment > 0 ? '<span class="cw">↷</span>' : '<span class="ccw">↶</span>';
      return `<tr data-term="m:${i}"><td>${what}</td><td class="num">${fixed(t.force, decimals)} kN ${dirArrow}</td><td class="num">${length(t.lever, decimals)} m</td><td class="c">${sense}</td><td class="num">${fixed(t.moment, decimals)}</td></tr>`;
    });
    const unknownRow = `<tr class="unknown" data-term="mu"><td>${tr`${htmlName(m.unknown)} (gesucht)`}</td><td class="num">?</td><td class="num">${length(m.unknownLever, decimals)} m</td><td class="c">${m.unknownSense > 0 ? '<span class="cw">↷</span>' : '<span class="ccw">↶</span>'}</td><td class="num">${m.unknownSense > 0 ? '+' : '−'}${length(m.unknownLever, decimals)} · ${htmlName(m.unknown)}</td></tr>`;
    body += termsTableHtml(`${unknownRow}${rows.join('')}`, fixed(m.known, decimals));
    if (zeroLever.length) {
      body += `<p class="sol-note">${tr`Hebelarm 0 (Wirkungslinie durch den Drehpunkt): ${zeroLever.map((term) => qLabel(term)).join(', ')}.`}</p>`;
    }
    if (explain) body += explainM(result, decimals);
    blocks.push(step(2, t_`Σ M = 0 (DP: ${escapeHtml(m.pivot)})`, t_('<span class="cw">↷</span> im Uhrzeigersinn positiv · <span class="ccw">↶</span> gegen den Uhrzeigersinn negativ'), body));
  }

  // 3) ΣV = 0
  {
    const v = steps.v;
    const items = [
      { sign: 1, body: mark('vu', texName(v.unknown)) },
      { sign: 1, body: mark('vk', texName(v.knownName)) },
      ...v.terms.map((t, i) => ({ sign: Math.sign(t.value) || 1, body: mark(`v:${i}`, t.q !== undefined ? qProduct(t, decimals) : n(Math.abs(t.value), decimals)) })),
    ];
    let body = `<div class="sol-eq">${tex(`\\sum V = 0:\\quad ${joinSigned(items)} = 0`)}</div>`;
    const known = v.known;
    const down = n(v.downward, decimals);
    const knownText = n(Math.abs(known), decimals);
    const vText = n(v.result, decimals);
    const vCalc = Number(down) + (known >= 0 ? -1 : 1) * Number(knownText);
    body += `<div class="sol-eq">${tex(`${texName(v.unknown)} = ${down} ${known >= 0 ? '-' : '+'} ${knownText} ${relation(vCalc, vText)} ${vText}${unit('kN')}`)}</div>`;
    body += `<div class="sol-res">${tex(resultLine(v.unknown, v.result, decimals, 'up', 'down'))}</div>`;
    if (explain) body += explainV(result, decimals);
    blocks.push(step(3, 'Σ V = 0', t_('Kräfte nach oben positiv'), body));
  }

  // 4) Kontrolle
  {
    const c = steps.check;
    const ok = Math.abs(c.residual) < 1e-6;
    let body = `<div class="sol-eq">${tex(`\\sum M_{(${c.pivot})} = ${n(c.residual, Math.max(decimals, 2))}${unit('kNm')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div><p class="sol-note">${t('Momentensumme aller Kräfte und Reaktionen um das andere Lager.')}</p>`;
    if (explain) body += explainCheck(result, decimals);
    blocks.push(step(4, t_`Kontrolle: Σ M = 0 (DP: ${escapeHtml(c.pivot)})`, '', body));
  }

  blocks.push(...tailBlocks(result, forces, decimals, explain, 5, basis));
  return `${summaryChips(result, decimals)}${blocks.join('')}`;
}

// Lagerkräfte als Übersicht über dem Lösungsweg: je Lager Art, Kraft mit Pfeil, bei der Einspannung das Moment
export function summaryChips(result, decimals) {
  const summary = result.reactions.map((r) => {
    const pieces = [];
    // wie StatiCulator Web: A_x gehört zum Ergebnis von Σ H, auch wenn es 0 ist
    if (r.hasRx) pieces.push(`${r.name}x = ${fixed(Math.abs(r.Rx), decimals)} kN ${Math.abs(r.Rx) < 1e-9 ? '' : r.Rx > 0 ? '→' : '←'}`);
    pieces.push(`${r.name}z = ${fixed(Math.abs(r.Rz), decimals)} kN ${Math.abs(r.Rz) < 1e-9 ? '' : r.Rz > 0 ? '↑' : '↓'}`);
    if (r.hasM) pieces.push(`M${r.name} = ${fixed(Math.abs(r.M), decimals)} kNm ${Math.abs(r.M) < 1e-9 ? '' : r.M > 0 ? '↻' : '↺'}`);
    const type = r.type === 'einspannung' ? t('Einspannung') : r.type === 'fest' ? t('Gelenklager (fest)') : t('Rollenlager');
    return `<div class="chip"><span class="chip-name">${escapeHtml(r.name)}</span><span>${type}</span><strong>${pieces.map(escapeHtml).join(' · ')}</strong></div>`;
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
      const vText = jumpV ? `${fixed(e.vLeft, decimals)} / ${fixed(e.vRight, decimals)}` : fixed(e.vRight, decimals);
      const mText = jumpM ? `${fixed(e.mLeft, decimals)} / ${fixed(e.mRight, decimals)}` : fixed(e.mLeft, decimals);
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
    body += `<div class="sol-res">${tex(`M_{\\max} = ${n(forces.mMax.m, decimals)}${unit('kNm')}\\ \\ (x = ${measure(forces.mMax.x)}\\,\\text{m}),\\qquad M_{\\min} = ${n(forces.mMin.m, decimals)}${unit('kNm')}\\ \\ (x = ${measure(forces.mMin.x)}\\,\\text{m})`)}</div>`;
    body += `<div class="sol-res">${tex(`V_{\\max} = ${n(forces.vMax.v, decimals)}${unit('kN')},\\qquad V_{\\min} = ${n(forces.vMin.v, decimals)}${unit('kN')}`)}</div>`;
    const clamps = forces.couples.filter((c) => c.clamp);
    if (clamps.length) {
      body += `<p class="sol-note">${tr`An der Einspannung springt M um das Einspannmoment: ${clamps.map((c) => tr`${htmlName(c.label)} = ${fixed(Math.abs(c.c), decimals)} kNm ${c.c > 0 ? '↻' : '↺'} bei x = ${measure(c.x)} m`).join('; ')}. Am eingespannten Trägerende ist M also nicht 0.`}</p>`;
    }
    body += `<details class="sol-details"><summary>${t('Werte an allen Stellen (links / rechts der Stelle)')}</summary><table class="sol-table"><thead><tr><th class="num">x [m]</th><th class="num">V [kN]</th><th class="num">M [kNm]</th></tr></thead><tbody>${rows.join('')}</tbody></table></details>`;
    if (explain) body += explainForces(forces, zeros, decimals, result.reactions.map((r) => r.x));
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
  let body = `<div class="sol-eq">${tex(`E \\cdot I = ${sectionTex(E)}${unit('N/mm^2')} \\cdot ${sectionTex(I)}${unit('cm^4')} = ${sectionTex(EI)}${unit('kNm^2')}`)}</div>`;
  body += `<div class="sol-res">${tex(`w_{\\max} = ${n(w, wd)}${unit('mm')}\\ \\ {(x = ${measure(x)}\\,\\text{m})}`)}</div>`;
  // Welches I? Mit eingeschalteter Bemessung das gewählte Profil (wie die Biegelinie im Bild), sonst die Karte „Träger“
  const source = !profile
    ? t('Mit E und I aus der Karte „Träger“, wie die Biegelinie im Bild.')
    : profile.selfWeight > 0
      ? tr`Mit dem gewählten Profil der Bemessung (${escapeHtml(profile.name)}) samt Eigengewicht g = ${fixed(profile.selfWeight, 3)} kN/m, wie die Biegelinie im Bild.`
      : tr`Mit dem gewählten Profil der Bemessung (${escapeHtml(profile.name)}), wie die Biegelinie im Bild.`;
  body += `<p class="sol-note">${source}</p>`;
  body += `<p class="sol-note">${t('Gerechnet mit dem Übertragungsverfahren der BeamSmith-Desktop-App (EI · w″ = −M, w = 0 an jedem Lager, an einer Einspannung auch w′ = 0).')}</p>`;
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
