// Lösungsweg für den Kragarm mit Einspannung und für statisch unbestimmte Durchlaufträger (Dreimomentengleichung).
// Gleicher Stil wie der Träger auf zwei Lagern (solution.js): Schritte mit Gleichung, doppelt unterstrichenem
// Ergebnis und im Erklärmodus „Warum?“-Boxen mit den Werten der Aufgabe.
import { tex, step, why, unit, n, joinSigned, resultLine, forceBody, qLabel, CW_COLOR, CCW_COLOR, relation, shownMomentSum } from './solution.js';
import { fixed, measure, escapeHtml, texName, htmlName, length } from '../shared/format.js';

const turn = (sign, body) => `{\\color{${sign > 0 ? CW_COLOR : CCW_COLOR}}${sign > 0 ? '\\curvearrowright' : '\\curvearrowleft'}\\, ${body}}`;
const momentArrow = (value) => (value > 0 ? `{\\color{${CW_COLOR}}\\circlearrowright}` : `{\\color{${CCW_COLOR}}\\circlearrowleft}`);

// Moment mit Drehsinn als Ergebnis: „M_A = −120 kNm ⇒ 120 kNm ↺“ (im Uhrzeigersinn positiv)
function momentResult(name, value, decimals) {
  const zero = Math.abs(value) < 0.5 * Math.pow(10, -decimals);
  if (zero) return `\\underline{\\underline{${texName(name)} = 0${unit('kNm')}}}`;
  const magnitude = n(Math.abs(value), decimals);
  if (value > 0) return `\\underline{\\underline{${texName(name)} = ${magnitude}${unit('kNm')}\\ ${momentArrow(value)}}}`;
  return `${texName(name)} = ${n(value, decimals)}${unit('kNm')}\\ \\Rightarrow\\ \\underline{\\underline{${magnitude}${unit('kNm')}\\ ${momentArrow(value)}}}`;
}

// Stützmoment (inneres Moment, Zug unten positiv) als Ergebnis
function supportMomentResult(name, value, decimals) {
  return `\\underline{\\underline{${texName(name)} = ${n(value, decimals)}${unit('kNm')}}}`;
}

function termsTable(terms, decimals, unknownRow, sum) {
  const rows = terms.map((t) => {
    const dirArrow = { up: '↑', down: '↓' }[t.dir] || '';
    const what = t.kind === 'q' ? `${qLabel(t)} = ${t.half ? '½ · ' : ''}${fixed(t.q, decimals)} kN/m · ${length(t.length, decimals)} m` : htmlName(t.label);
    const sense = t.lever < 1e-9 || Math.abs(t.moment) < 1e-12 ? '–' : t.moment > 0 ? '<span class="cw">↷</span>' : '<span class="ccw">↶</span>';
    return `<tr><td>${what}</td><td class="num">${fixed(t.force, decimals)} kN ${dirArrow}</td><td class="num">${length(t.lever, decimals)} m</td><td class="c">${sense}</td><td class="num">${fixed(t.moment, decimals)}</td></tr>`;
  });
  return `<details class="sol-details"><summary>Glieder der Momentensumme (Kraft · Hebelarm)</summary><table class="sol-table"><thead><tr><th>Kraft</th><th class="num">Betrag</th><th class="num">Hebelarm</th><th class="c">Drehsinn</th><th class="num">Moment [kNm]</th></tr></thead><tbody>${unknownRow}${rows.join('')}<tr class="sum"><td colspan="4">Summe der bekannten Glieder</td><td class="num">${fixed(sum, decimals)}</td></tr></tbody></table></details>`;
}

// ---------- Kragarm: Einspannung allein ----------

export function cantileverBlocks(result, decimals, explain) {
  const steps = result.steps;
  const clamp = result.reactions.find((r) => r.type === 'einspannung');
  const A = clamp.name;
  const blocks = [];

  // 1) ΣV = 0
  {
    const items = [{ sign: 1, body: texName(`${A}_z`) }, ...steps.terms.map((t) => ({ sign: Math.sign(t.value) || 1, body: t.kind === 'q' ? `(${forceBody(t, decimals).slice(1, -1)})` : n(Math.abs(t.value), decimals) }))];
    let body = `<div class="sol-eq">${tex(`\\sum V = 0:\\quad ${joinSigned(items)} = 0`)}</div>`;
    body += `<div class="sol-res">${tex(resultLine(`${A}_z`, clamp.Rz, decimals, 'up', 'down'))}</div>`;
    if (explain) {
      body += why('Warum reicht hier das Gleichgewicht?', [
        `Die Einspannung <b>${escapeHtml(A)}</b> hält den Träger senkrecht fest (${htmlName(`${A}_z`)}) und verhindert, dass er sich verdreht (Einspannmoment ${htmlName(`M_${A}`)}). Mehr Lager gibt es nicht: zwei Unbekannte, zwei Gleichungen (ΣV = 0 und ΣM = 0). Der Kragarm ist <b>statisch bestimmt</b>.`,
        `In ΣV steht nur ${htmlName(`${A}_z`)} als Unbekannte: Es muss alle senkrechten Lasten zusammen tragen, hier ${fixed(Math.abs(steps.v.downward), decimals)} kN ${steps.v.downward >= 0 ? 'nach unten' : 'nach oben'}.`,
        'Ohne waagrechte Lasten ist ΣH = 0 sofort erfüllt, die waagrechte Lagerkraft ist 0.',
      ]);
    }
    blocks.push(step(1, 'Σ V = 0', 'Kräfte nach oben positiv', body));
  }

  // 2) ΣM = 0 um die Einspannung
  {
    const active = steps.terms.filter((t) => t.lever >= 1e-9 && Math.abs(t.moment) > 1e-12);
    const items = [{ sign: 1, body: turn(1, texName(`M_${A}`)) }, ...active.map((t) => ({ sign: Math.sign(t.moment), body: turn(Math.sign(t.moment), `${forceBody(t, decimals)} \\cdot ${length(t.lever, decimals)}`) }))];
    let body = `<div class="sol-eq">${tex(`\\sum M_{(${A})} = 0:\\quad ${joinSigned(items)} = 0`)}</div>`;
    if (Math.abs(steps.m.known) > 1e-9) {
      body += `<p class="sol-note">Resultierendes Moment der Lasten um ${escapeHtml(A)}: ${tex(`${n(Math.abs(steps.m.known), decimals)}${unit('kNm')}\\ ${momentArrow(steps.m.known)}`)} (${steps.m.known > 0 ? 'im Uhrzeigersinn' : 'gegen den Uhrzeigersinn'}). Die Einspannung muss es mit Gegendrehung ausgleichen.</p>`;
    }
    const mText = n(-steps.m.known, decimals);
    body += `<div class="sol-eq">${tex(`${texName(`M_${A}`)} ${relation(-shownMomentSum(active, decimals), mText)} ${mText}${unit('kNm')}`)}</div>`;
    body += `<div class="sol-res">${tex(momentResult(`M_${A}`, clamp.M, decimals))}</div>`;
    const atLeft = Math.abs(clamp.x - Math.min(...result.resolved.axis.map((p) => p.x))) < 1e-9;
    const inner = atLeft ? clamp.M : -clamp.M;
    body += `<p class="sol-note">Im Träger wirkt damit am eingespannten Ende das Moment ${tex(`M = ${n(inner, decimals)}${unit('kNm')}`)}${inner < 0 ? ' (Zug oben, wie beim Kragarm üblich)' : ''}.</p>`;
    const unknownRow = `<tr class="unknown"><td>${htmlName(`M_${A}`)} (gesucht)</td><td class="num">–</td><td class="num">–</td><td class="c"><span class="cw">↷</span></td><td class="num">+${htmlName(`M_${A}`)}</td></tr>`;
    body += termsTable(steps.terms, decimals, unknownRow, steps.m.known);
    if (explain) {
      body += why(`Warum um die Einspannung ${escapeHtml(A)}?`, [
        `Um ${escapeHtml(A)} hat ${htmlName(`${A}_z`)} den Hebelarm 0. In der Momentensumme bleibt nur das Einspannmoment ${htmlName(`M_${A}`)} als Unbekannte – es ist ein Moment und hat keinen Hebelarm.`,
        'Vorzeichen: im Uhrzeigersinn <span class="cw">↷</span> positiv. Kommt das Einspannmoment negativ heraus, dreht es gegen den Uhrzeigersinn.',
        '<i>Typischer Fehler:</i> Das Einspannmoment vergessen oder mit einem Hebelarm multiplizieren.',
      ]);
    }
    blocks.push(step(2, `Σ M = 0 (DP: ${escapeHtml(A)})`, '<span class="cw">↷</span> im Uhrzeigersinn positiv · <span class="ccw">↶</span> gegen den Uhrzeigersinn negativ', body));
  }

  // 3) Kontrolle: Momentensumme um das freie Ende
  {
    const xs = result.resolved.axis.map((p) => p.x);
    const free = Math.abs(clamp.x - Math.min(...xs)) < 1e-9 ? Math.max(...xs) : Math.min(...xs);
    // im Uhrzeigersinn positiv: Lagerkraft nach oben links vom Punkt dreht rechtsherum
    let residual = clamp.M + (free - clamp.x) * clamp.Rz;
    for (const t of steps.terms) residual += -(t.x - free) * t.value;
    const ok = Math.abs(residual) < 1e-6;
    let body = `<div class="sol-eq">${tex(`\\sum M_{(x = ${measure(free)})} = ${n(residual, Math.max(decimals, 2))}${unit('kNm')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div><p class="sol-note">Momentensumme aller Lasten, der Lagerkraft und des Einspannmoments um das freie Trägerende.</p>`;
    if (explain) body += why('Wozu die Kontrolle?', ['Um einen anderen Punkt gerechnet, kommen jetzt alle Kräfte und das Einspannmoment vor. Kommt 0 heraus, stimmen Lagerkraft und Einspannmoment.']);
    blocks.push(step(3, 'Kontrolle: Σ M = 0 (freies Ende)', '', body));
  }
  return blocks;
}

// ---------- Durchlaufträger: Dreimomentengleichung ----------

export function continuousBlocks(result, decimals, explain) {
  const s = result.steps;
  if (!s || !s.ok) return [step(1, 'Dreimomentengleichung', '', `<p class="sol-error">${escapeHtml((s && s.error) || 'Nicht lösbar.')}</p>`)];
  const blocks = [];
  const M = (support) => texName(`M_${support.name}`);
  const lSym = (span) => `l_{${span.number}}`;
  const Lsym = (span) => `\\mathcal{L}_{${span.number}}`;
  const Rsym = (span) => `\\mathcal{R}_{${span.number}}`;
  const len = (v) => length(v, decimals);
  const supports = s.supports;
  const unknownSupports = s.unknowns.map((j) => supports[j]);
  const clamps = supports.filter((sp) => sp.type === 'einspannung');
  const overhangs = supports.filter((sp) => sp.moment.kind === 'overhang');
  let number = 1;

  // 1) Grad der statischen Unbestimmtheit
  {
    const unknownReactions = [];
    for (const sp of supports) {
      unknownReactions.push(texName(`${sp.name}_z`));
      if (sp.type === 'einspannung') unknownReactions.push(texName(`M_${sp.name}`));
    }
    const r = unknownReactions.length;
    let body = `<div class="sol-eq">${tex(`\\text{Unbekannte: } ${unknownReactions.join(',\\ ')}\\quad (r = ${r})`)}</div>`;
    body += `<div class="sol-eq">${tex(`n = r - 2 = ${r} - 2 = ${r - 2}`)}</div>`;
    const known = supports.filter((sp) => sp.moment.kind !== 'unknown');
    body += `<p class="sol-note">Gleichgewicht liefert nur zwei Gleichungen (Σ V = 0, Σ M = 0; ohne waagrechte Lasten ist Σ H = 0 erfüllt). Das System ist <b>${r - 2}-fach statisch unbestimmt</b>. Zuerst werden deshalb die Momente über den Lagern bestimmt: unbekannt ${unknownSupports.map((sp) => htmlName(`M_${sp.name}`)).join(', ')}`
      + `${known.length ? `; bekannt ${known.map((sp) => `${htmlName(`M_${sp.name}`)} = ${sp.moment.kind === 'zero' ? '0 (Endlager)' : `${fixed(sp.moment.value, decimals)} kNm (Kragarm)`}`).join(', ')}` : ''}.</p>`;
    if (explain) {
      body += why('Warum reicht das Gleichgewicht nicht?', [
        `Mit Σ V = 0 und Σ M = 0 lassen sich nur zwei Unbekannte bestimmen. Hier gibt es ${r}: ${r - 2} ${r - 2 === 1 ? 'Lagerkraft ist' : 'Lagerkräfte sind'} „zu viel“. Welche Kräfte wirklich entstehen, hängt davon ab, wie sich der Träger verformt.`,
        `Darum nimmt man die Biegelinie dazu: Über einem Innenlager läuft der Träger durch, die Biegelinie hat links und rechts des Lagers <b>dieselbe Neigung</b> (kein Knick)${clamps.length ? ', und an einer Einspannung ist die Neigung 0' : ''}. Jede solche Bedingung ergibt eine Gleichung für die Stützmomente – die <b>Dreimomentengleichung</b>.`,
        'Sind die Stützmomente bekannt, ist jedes Feld ein einfacher Balken mit bekannten Randmomenten. Dann folgen die Lagerkräfte wieder aus dem Gleichgewicht.',
      ]);
    }
    blocks.push(step(number++, `Statisch unbestimmt (n = ${r - 2})`, 'r Unbekannte, 2 Gleichgewichtsbedingungen', body));
  }

  // 2) Kragmomente (bekannt)
  if (overhangs.length) {
    let body = '';
    for (const sp of overhangs) {
      const m = sp.moment;
      // jedes Glied mit seinem Vorzeichen: Last nach unten am Kragarm gibt Zug oben (negativ), nach oben positiv
      let calc = 0;
      const terms = m.parts.map((p) => {
        const contribution = m.side === 'left' ? p.force * p.lever : -p.force * p.lever;
        const sign = Math.sign(contribution) || 1;
        const F = n(Math.abs(p.force), decimals);
        const a = len(Math.abs(p.lever));
        calc += sign * Number(F) * Number(a);
        return { sign, body: `${F} \\cdot ${a}` };
      });
      const mText = n(m.value, decimals);
      // ohne Last auf dem Kragarm einfach „M = 0“ (nicht „M = 0 = 0.00 kNm“)
      body += `<div class="sol-eq">${tex(terms.length ? `${M(sp)} = ${joinSigned(terms)} ${relation(calc, mText)} ${mText}${unit('kNm')}` : `${M(sp)} = 0${unit('kNm')}\\quad (\\text{Kragarm ohne Last})`)}</div>`;
      body += `<p class="sol-note">Kragarm ${m.side === 'left' ? 'links' : 'rechts'} von Lager ${escapeHtml(sp.name)}, Länge ${len(m.length)} m: Lasten mal Abstand zum Lager (bei Streckenlasten die Resultierende im Schwerpunkt).</p>`;
    }
    if (explain) {
      body += why('Warum ist das Kragmoment bekannt?', [
        'Am Kragarm gibt es kein weiteres Lager: Schneidet man ihn am Lager ab, hält allein das Moment im Träger die Lasten im Gleichgewicht. Es ist deshalb statisch bestimmt und geht als bekannter Wert in die Dreimomentengleichung.',
        'Lasten nach unten auf dem Kragarm ergeben Zug oben, das Stützmoment ist dann negativ.',
      ]);
    }
    blocks.push(step(number++, 'Kragmomente', 'Moment über dem Lager aus dem Kragarm', body));
  }

  // 3) Belastungsglieder je Feld
  {
    let body = '';
    for (const span of s.spans) {
      body += `<h4 class="sol-sub">Feld ${span.number} (${escapeHtml(span.left)}–${escapeHtml(span.right)}), ${tex(`${lSym(span)} = ${len(span.l)}\\,\\text{m}`)}</h4>`;
      if (!span.items.length) {
        body += `<div class="sol-eq">${tex(`${Lsym(span)} = ${Rsym(span)} = 0\\quad\\text{(keine Last im Feld)}`)}</div>`;
        continue;
      }
      const Lparts = [];
      const Rparts = [];
      for (const item of span.items) {
        if (item.kind === 'F') {
          const F = n(item.F, decimals);
          const a = len(item.a);
          const b = len(item.b);
          const l = len(span.l);
          const LText = n(item.L, decimals);
          const calc = (Number(F) * Number(a) * Number(b) * (Number(l) + Number(b))) / Number(l);
          body += `<div class="sol-eq">${tex(`${texName(item.label)}:\\ \\mathcal{L} = \\dfrac{F\\,a\\,b\\,(l + b)}{l} = \\dfrac{${F} \\cdot ${a} \\cdot ${b} \\cdot (${l} + ${b})}{${l}} ${relation(calc, LText)} ${LText},\\quad \\mathcal{R} = \\dfrac{F\\,a\\,b\\,(l + a)}{l} = ${n(item.R, decimals)}`)}</div>`;
        } else if (item.full && item.uniform) {
          const LText = n(item.L, decimals);
          const calc = (Number(len(item.q)) * Number(len(span.l)) ** 3) / 4;
          body += `<div class="sol-eq">${tex(`${texName(item.label)}:\\ \\mathcal{L} = \\mathcal{R} = \\dfrac{q\\,l^3}{4} = \\dfrac{${len(item.q)} \\cdot ${len(span.l)}^3}{4} ${relation(calc, LText)} ${LText}`)}</div>`;
        } else {
          const what = item.uniform ? `q = ${len(item.q1)}` : `q = ${len(item.q1)} \\ldots ${len(item.q2)}`;
          body += `<div class="sol-eq">${tex(`${texName(item.label)}\\ (${what}\\,\\text{kN/m},\\ x = ${len(item.c)} \\ldots ${len(item.d)}\\,\\text{m}):\\ \\mathcal{L} = ${n(item.L, decimals)},\\quad \\mathcal{R} = ${n(item.R, decimals)}`)}</div>`;
        }
        Lparts.push(n(item.L, decimals));
        Rparts.push(n(item.R, decimals));
      }
      if (span.items.length > 1) {
        const sum = (parts) => parts.reduce((total, part) => total + Number(part), 0);
        const LText = n(span.L, decimals);
        const RText = n(span.R, decimals);
        body += `<div class="sol-eq">${tex(`${Lsym(span)} = ${Lparts.join(' + ').replace(/\+ -/g, '- ')} ${relation(sum(Lparts), LText)} ${LText}${unit('kNm^2')},\\quad ${Rsym(span)} = ${Rparts.join(' + ').replace(/\+ -/g, '- ')} ${relation(sum(Rparts), RText)} ${RText}${unit('kNm^2')}`)}</div>`;
      } else {
        body += `<div class="sol-res">${tex(`${Lsym(span)} = ${n(span.L, decimals)}${unit('kNm^2')},\\quad ${Rsym(span)} = ${n(span.R, decimals)}${unit('kNm^2')}`)}</div>`;
      }
    }
    body += '<p class="sol-note">ℒ gehört zum linken, ℛ zum rechten Ende des Feldes. Teil- und Trapezlasten: ℒ = ∫ q · x · (l − x) · (2l − x) / l dx, ℛ = ∫ q · x · (l² − x²) / l dx (x ab dem linken Lager) – wie viele kleine Einzellasten q · dx.</p>';
    if (explain) {
      body += why('Was sind Belastungsglieder?', [
        'Jedes Feld wird zuerst als einfacher Balken auf zwei Lagern betrachtet. Unter seinen Lasten verdreht er sich an beiden Enden; die Belastungsglieder ℒ (linkes Ende) und ℛ (rechtes Ende) sind ein Mass dafür: 6 · E · I mal der Endverdrehung.',
        'Für die häufigsten Fälle gibt es Tabellenwerte: Gleichlast über das ganze Feld ℒ = ℛ = q · l³ / 4, Einzellast ℒ = F · a · b · (l + b) / l und ℛ = F · a · b · (l + a) / l (a ab links, b ab rechts). Mehrere Lasten im Feld zählt man zusammen.',
        'Allgemein: ℒ = 6 · A₀ · b<sub>s</sub> / l und ℛ = 6 · A₀ · a<sub>s</sub> / l mit der Fläche A₀ der Momentenlinie des einfachen Balkens und dem Abstand ihres Schwerpunkts vom rechten bzw. linken Lager.',
      ]);
    }
    blocks.push(step(number++, 'Belastungsglieder', 'Felder als einfache Balken, ℒ links · ℛ rechts', body));
  }

  // 4) Dreimomentengleichungen
  {
    let body = `<div class="sol-eq">${tex('M_{i-1}\\, l_i + 2\\, M_i\\, (l_i + l_{i+1}) + M_{i+1}\\, l_{i+1} = -\\,(\\mathcal{R}_i + \\mathcal{L}_{i+1})')}</div>`;
    if (clamps.length) body += `<p class="sol-note">An einer Einspannung (gedachtes Feld der Länge 0 davor bzw. dahinter): ${tex('2\\, M_A\\, l_1 + M_B\\, l_1 = -\\,\\mathcal{L}_1')} bzw. am rechten Ende ${tex('M_{i-1}\\, l_i + 2\\, M_i\\, l_i = -\\,\\mathcal{R}_i')}.</p>`;
    for (const eq of s.equations) {
      const sp = supports[eq.support];
      const coeffTerms = [];
      const numberTerms = [];
      const simplified = [];
      let rhs = eq.rhs;
      // rechte Seite noch einmal mit den gezeigten Zahlen (Belastungsglieder, bekannte Momente, Längen)
      let rhsCalc = eq.kind === 'inner'
        ? -(Number(n(s.spans[eq.support - 1].R, decimals)) + Number(n(s.spans[eq.support].L, decimals)))
        : -Number(n(-eq.rhs, decimals));
      for (const [index, c] of [...eq.coeff].sort((a, b) => a[0] - b[0])) {
        const other = supports[index];
        // symbolisch und mit Zahlen; bekannte Momente eingesetzt (negative in Klammern)
        if (index === eq.support) {
          const spans = eq.kind === 'inner' ? `(${lSym(s.spans[eq.support - 1])} + ${lSym(s.spans[eq.support])})` : lSym(eq.kind === 'clamp-left' ? s.spans[0] : s.spans[eq.support - 1]);
          coeffTerms.push(`2\\, ${M(other)}\\, ${spans}`);
          numberTerms.push(`2 \\cdot ${M(other)} \\cdot ${eq.kind === 'inner' ? `(${len(s.spans[eq.support - 1].l)} + ${len(s.spans[eq.support].l)})` : len(c / 2)}`);
        } else {
          const span = index < eq.support ? s.spans[index] : s.spans[eq.support];
          coeffTerms.push(`${M(other)}\\, ${lSym(span)}`);
          const value = other.moment.value;
          if (other.moment.kind === 'unknown') numberTerms.push(`${M(other)} \\cdot ${len(c)}`);
          else numberTerms.push(`${value < 0 ? `(${n(value, decimals)})` : n(value, decimals)} \\cdot ${len(c)}`);
        }
        // Beiwert wie oben eingesetzt (Längen ohne Rundung), z. B. 2 · (3.25 + 4) = 14.5
        if (other.moment.kind === 'unknown') simplified.push({ sign: Math.sign(c) || 1, body: `${len(Math.abs(c))}\\, ${M(other)}` });
        else {
          rhs -= c * other.moment.value;
          rhsCalc -= Number(n(other.moment.value, decimals)) * Number(len(c));
        }
      }
      const rhsSym = eq.kind === 'inner' ? `-(${Rsym(s.spans[eq.support - 1])} + ${Lsym(s.spans[eq.support])})` : eq.kind === 'clamp-left' ? `-${Lsym(s.spans[0])}` : `-${Rsym(s.spans[eq.support - 1])}`;
      // negative Belastungsglieder (Lasten nach oben) in Klammern, damit kein doppeltes Minus entsteht
      const paren = (value) => (value < 0 ? `(${n(value, decimals)})` : n(value, decimals));
      const rhsNum = eq.kind === 'inner' ? `-(${paren(s.spans[eq.support - 1].R)} + ${paren(s.spans[eq.support].L)})` : `-${paren(-eq.rhs)}`;
      body += `<h4 class="sol-sub">${eq.kind === 'inner' ? `Lager ${escapeHtml(sp.name)}` : `Einspannung ${escapeHtml(sp.name)}`}</h4>`;
      body += `<div class="sol-eq">${tex(`${coeffTerms.join(' + ')} = ${rhsSym}`)}</div>`;
      body += `<div class="sol-eq">${tex(`${numberTerms.join(' + ')} = ${rhsNum}`)}</div>`;
      const rhsText = n(rhs, decimals);
      body += `<div class="sol-eq">${tex(`${joinSigned(simplified)} ${relation(rhsCalc, rhsText)} ${rhsText}`)}</div>`;
    }
    if (explain) {
      body += why('Woher kommt die Gleichung?', [
        'Am Innenlager stossen zwei Felder zusammen. Jedes dreht sich am Lager unter seinen Lasten (Belastungsglieder) und unter den Stützmomenten an seinen Enden. Weil der Träger durchläuft, müssen beide Felder am Lager <b>gleich</b> verdreht sein – daraus entsteht genau diese Gleichung.',
        'Es kommen immer nur drei Momente vor: das am Lager selbst und die an den beiden Nachbarlagern. Deshalb heisst sie Dreimomentengleichung (Clapeyron). EI ist überall gleich und fällt heraus.',
        'Bekannte Momente (Endlager 0, Kragmomente) setzt man ein und bringt sie auf die rechte Seite.',
      ]);
    }
    blocks.push(step(number++, 'Dreimomentengleichungen', `je Unbekannte eine Gleichung (${s.equations.length})`, body));
  }

  // 5) Stützmomente
  {
    let body = '';
    if (s.equations.length > 1) body += `<p class="sol-note">Das Gleichungssystem mit ${s.equations.length} Unbekannten auflösen (z. B. eine Gleichung nach einem Moment umstellen und in die andere einsetzen):</p>`;
    for (const sp of unknownSupports) body += `<div class="sol-res">${tex(supportMomentResult(`M_${sp.name}`, sp.moment.value, decimals))}</div>`;
    const known = supports.filter((sp) => sp.moment.kind !== 'unknown');
    if (known.length) body += `<p class="sol-note">Bekannt: ${known.map((sp) => `${htmlName(`M_${sp.name}`)} = ${fixed(sp.moment.value, decimals)} kNm`).join(', ')}.</p>`;
    if (explain) {
      body += why('Was sagen die Stützmomente?', [
        'Ein negatives Stützmoment heisst Zug oben: Über dem Innenlager biegt sich der Träger nach oben (wie über einer Kante). Im Feld bleibt dafür weniger positives Moment als beim einfachen Balken – das ist der Vorteil des Durchlaufträgers.',
        clamps.length ? 'Das Einspannmoment ist das Moment im Träger direkt an der Einspannung; meist ist es ebenfalls negativ.' : '',
      ]);
    }
    blocks.push(step(number++, 'Stützmomente', 'M positiv: Zug unten', body));
  }

  // 6) Lagerkräfte aus den Feldern
  {
    let body = '';
    for (const span of s.spans) {
      const ml = span.ml < 0 ? `(${n(span.ml, decimals)})` : n(span.ml, decimals);
      const mr = n(span.mr, decimals);
      const l = len(span.l);
      const A0 = n(span.A0, decimals);
      const B0 = n(span.B0, decimals);
      const shift = (Number(mr) - Number(n(span.ml, decimals))) / Number(l);
      const VlText = n(span.Vl, decimals);
      const VrText = n(span.Vr, decimals);
      body += `<h4 class="sol-sub">Feld ${span.number} (${escapeHtml(span.left)}–${escapeHtml(span.right)})</h4>`;
      body += `<div class="sol-eq">${tex(`A_0 = ${A0},\\ B_0 = ${B0}\\,\\text{kN}\\quad\\text{(einfacher Balken)}`)}</div>`;
      body += `<div class="sol-eq">${tex(`V_{${span.number},${span.left}} = A_0 + \\dfrac{${texName(`M_${span.right}`)} - ${texName(`M_${span.left}`)}}{${lSym(span)}} = ${A0} + \\dfrac{${mr} - ${ml}}{${l}} ${relation(Number(A0) + shift, VlText)} ${VlText}${unit('kN')}`)}</div>`;
      body += `<div class="sol-eq">${tex(`V_{${span.number},${span.right}} = B_0 - \\dfrac{${texName(`M_${span.right}`)} - ${texName(`M_${span.left}`)}}{${lSym(span)}} = ${B0} - \\dfrac{${mr} - ${ml}}{${l}} ${relation(Number(B0) - shift, VrText)} ${VrText}${unit('kN')}`)}</div>`;
    }
    body += '<h4 class="sol-sub">Lagerkräfte</h4>';
    for (const sp of supports) {
      const parts = sp.parts.map((p) => (p.from.startsWith('Feld') ? `V_{${p.from.slice(5)},${sp.name}}` : p.from === 'Kragarm' ? '\\text{Kragarm}' : texName(p.from)));
      const values = sp.parts.map((p, i) => (i > 0 && p.value < 0 ? `(${n(p.value, decimals)})` : n(p.value, decimals)));
      const value = sp.reaction ? sp.reaction.Rz : sp.total;
      const totalText = n(sp.total, decimals);
      const calc = sp.parts.reduce((sum, p) => sum + Number(n(p.value, decimals)), 0);
      // nur ein Anteil (Endlager): ohne die doppelte Zahl „= 28.98 = 28.98“
      body += `<div class="sol-eq">${tex(parts.length > 1 ? `${texName(`${sp.name}_z`)} = ${parts.join(' + ')} = ${values.join(' + ')} ${relation(calc, totalText)} ${totalText}${unit('kN')}` : `${texName(`${sp.name}_z`)} = ${parts.join(' + ')} = ${totalText}${unit('kN')}`)}</div>`;
      body += `<div class="sol-res">${tex(resultLine(`${sp.name}_z`, value, decimals, 'up', 'down'))}</div>`;
      if (sp.type === 'einspannung' && sp.reaction) body += `<div class="sol-res">${tex(momentResult(`M_${sp.name}`, sp.reaction.M, decimals))}<span class="sol-note-inline"> (äusseres Einspannmoment, Drehsinn auf den Träger)</span></div>`;
    }
    if (explain) {
      body += why('Wie kommen die Lagerkräfte zustande?', [
        'Jedes Feld ist jetzt ein einfacher Balken mit bekannten Randmomenten. Seine Lagerkräfte sind die des einfachen Balkens (A₀, B₀) plus ein Anteil aus dem Unterschied der Randmomente: (M<sub>rechts</sub> − M<sub>links</sub>) / l. Er hebt das eine Ende so viel, wie er das andere drückt.',
        'Ein Innenlager bekommt Kraft aus beiden angrenzenden Feldern; dazu kommen Lasten auf einem Kragarm und Einzellasten genau auf dem Lager.',
        'Eine negative Lagerkraft zieht den Träger nach unten: Das Lager muss ihn festhalten (z. B. das Endlager, wenn nur das Nachbarfeld belastet ist).',
      ]);
    }
    blocks.push(step(number++, 'Lagerkräfte', 'Felder mit Randmomenten · Kräfte nach oben positiv', body));
  }

  // 7) Kontrolle ΣV = 0
  {
    const ok = Math.abs(s.check.residual) < 1e-6;
    const names = supports.map((sp) => texName(`${sp.name}_z`)).join(' + ');
    // Lasten zusammen nach unten (positiv) oder nach oben: Vorzeichen in der Gleichung entsprechend
    const loadTerm = s.loadTotal >= 0 ? `- ${n(s.loadTotal, decimals)}` : `+ ${n(-s.loadTotal, decimals)}`;
    let body = `<div class="sol-eq">${tex(`\\sum V = ${names} ${loadTerm} = ${n(s.check.residual, Math.max(decimals, 2))}${unit('kN')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div>`;
    body += `<p class="sol-note">Summe aller Lasten: ${fixed(Math.abs(s.loadTotal), decimals)} kN ${s.loadTotal >= 0 ? 'nach unten' : 'nach oben'}. Die Lagerkräfte stimmen mit dem Rechenkern der Desktop-App überein (Abweichung ${s.coreDeviation < 1e-9 ? 'unter 10⁻⁹' : s.coreDeviation.toExponential(1)} kN).</p>`;
    if (explain) body += why('Wozu die Kontrolle?', ['Σ V = 0 wurde zum Rechnen nicht benutzt: Die Lagerkräfte kommen aus den Feldern. Tragen sie zusammen genau die Lasten, sind Stützmomente und Lagerkräfte stimmig.']);
    blocks.push(step(number++, 'Kontrolle: Σ V = 0', '', body));
  }
  return blocks;
}
