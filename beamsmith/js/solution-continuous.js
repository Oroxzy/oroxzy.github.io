// Lösungsweg für den Kragarm mit Einspannung und für statisch unbestimmte Durchlaufträger (Dreimomentengleichung).
// Gleicher Stil wie der Träger auf zwei Lagern (solution.js): Schritte mit Gleichung, doppelt unterstrichenem
// Ergebnis und im Erklärmodus „Warum?“-Boxen mit den Werten der Aufgabe.
import { tex, step, why, unit, n, qProduct, momentBody, relation, shownMomentSum, termRow, termsTableHtml, explainNote } from './solution.js';
import { sumTitle, AXIS_HINT, SENSE_HINT, senseHtml, senseTex, turn, signedSum, equationTex, reactionTex, underlined } from '../shared/steps.js';
import { fixed, label, measure, escapeHtml, texName, htmlName, length } from '../shared/format.js';
import { t, t_, tr } from '../shared/i18n.js';

// Gleichgewicht mit den gemeinsamen Bausteinen aus shared/steps.js wie solution.js und StatiCulator Web (Prüfrunde 2,
// X-4): Titel „ΣV = 0“, Glieder der Momentensumme mit Einheiten und ↻/↺, Ergebnisse mit Einheit (reactionTex)

// Moment mit Drehsinn als Ergebnis: „M_A = −120 kNm ⇒ 120 kNm ↺“ (im Uhrzeigersinn positiv), Pfeil wie in der Summe
function momentResult(name, value, decimals) {
  const shown = n(value, decimals);
  if (Number(shown) === 0) return underlined(`${texName(name)} = ${shown}${unit('kNm')}`);
  const magnitude = n(Math.abs(value), decimals);
  if (value > 0) return underlined(`${texName(name)} = ${magnitude}${unit('kNm')}\\ ${senseTex(value)}`);
  return `${texName(name)} = ${shown}${unit('kNm')}\\ \\Rightarrow\\ ${underlined(`${magnitude}${unit('kNm')}\\ ${senseTex(value)}`)}`;
}

// Stützmoment (inneres Moment, Zug unten positiv) als Ergebnis
function supportMomentResult(name, value, decimals) {
  return underlined(`${texName(name)} = ${n(value, decimals)}${unit('kNm')}`);
}

// Gliedertabelle wie beim Träger auf zwei Lagern (termRow aus solution.js)
function termsTable(terms, decimals, unknownRow, sum) {
  return termsTableHtml(`${unknownRow}${terms.map((term) => termRow(term, decimals)).join('')}`, label(sum, decimals));
}

// ---------- Kragarm: Einspannung allein ----------

export function cantileverBlocks(result, decimals, explain) {
  const steps = result.steps;
  const clamp = result.reactions.find((r) => r.type === 'einspannung');
  const A = clamp.name;
  const blocks = [];

  // 1) ΣV = 0
  {
    // Einzellasten wie eingegeben (length), Streckenlasten als Produkt q · l
    const shown = steps.terms.map((term) => ({
      sign: Math.sign(term.value) || 1,
      text: term.kind === 'q' ? `(${qProduct(term, decimals)})` : length(Math.abs(term.value), decimals),
      value: term.kind === 'q'
        ? (term.half ? 0.5 : 1) * Math.abs(Number(length(term.q, decimals))) * Math.abs(Number(length(term.length, decimals)))
        : Math.abs(Number(length(term.value, decimals))),
    }));
    const items = [{ sign: 1, body: texName(`${A}_z`) }, ...shown.map((term) => ({ sign: term.sign, body: term.text }))];
    let body = `<div class="sol-eq">${tex(equationTex('V', items))}</div>`;
    // Ergebnis direkt aus den gezeigten Lasten: „=“ nur, wenn ihre Summe gerundet das gezeigte Ergebnis gibt
    const calc = -shown.reduce((sum, term) => sum + term.sign * term.value, 0);
    body += `<div class="sol-res">${tex(reactionTex(`${A}_z`, clamp.Rz, decimals, ['up', 'down'], 'kN', relation(calc, n(clamp.Rz, decimals))))}</div>`;
    if (explain) {
      body += explainNote(tr`Am Kragarm trägt die Einspannung alles allein: Ihre senkrechte Kraft ${htmlName(`${A}_z`)} gleicht die Summe der senkrechten Lasten aus, nach oben positiv.`);
      body += why(t('Warum reicht hier das Gleichgewicht?'), [
        tr`Die Einspannung <b>${escapeHtml(A)}</b> hält den Träger senkrecht fest (${htmlName(`${A}_z`)}) und verhindert, dass er sich verdreht (Einspannmoment ${htmlName(`M_${A}`)}). Mehr Lager gibt es nicht: zwei Unbekannte, zwei Gleichungen (ΣV = 0 und ΣM = 0). Der Kragarm ist <b>statisch bestimmt</b>.`,
        steps.v.downward >= 0
          ? tr`In ΣV steht nur ${htmlName(`${A}_z`)} als Unbekannte: Diese Lagerkraft muss alle senkrechten Lasten zusammen tragen, hier ${fixed(Math.abs(steps.v.downward), decimals)} kN nach unten.`
          : tr`In ΣV steht nur ${htmlName(`${A}_z`)} als Unbekannte: Diese Lagerkraft muss alle senkrechten Lasten zusammen tragen, hier ${fixed(Math.abs(steps.v.downward), decimals)} kN nach oben.`,
        t('Ohne waagrechte Lasten ist ΣH = 0 sofort erfüllt, die waagrechte Lagerkraft ist 0.'),
      ]);
    }
    blocks.push(step(1, sumTitle('V'), AXIS_HINT.V, body));
  }

  // 2) ΣM = 0 um die Einspannung
  {
    const active = steps.terms.filter((term) => term.lever >= 1e-9 && Math.abs(term.moment) > 1e-12);
    // Jedes Glied mit Drehpfeil davor (↻ im Uhrzeigersinn, ↺ dagegen) und mit Einheiten; das Einspannmoment ohne Hebelarm
    const items = [{ sign: 1, body: turn(1, texName(`M_${A}`)) }, ...active.map((term) => ({ sign: Math.sign(term.moment), body: turn(Math.sign(term.moment), momentBody(term, decimals)) }))];
    let body = `<div class="sol-eq">${tex(equationTex('M', items, A))}</div>`;
    if (Math.abs(steps.m.known) > 1e-9) {
      const sense = steps.m.known > 0 ? t('im Uhrzeigersinn') : t('gegen den Uhrzeigersinn');
      body += `<p class="sol-note">${tr`Resultierendes Moment der Lasten um ${escapeHtml(A)}: ${tex(`${n(Math.abs(steps.m.known), decimals)}${unit('kNm')}\\ ${senseTex(steps.m.known)}`)} (${sense}). Die Einspannung muss es mit Gegendrehung ausgleichen.`}</p>`;
    }
    const mText = n(-steps.m.known, decimals);
    body += `<div class="sol-eq">${tex(`${texName(`M_${A}`)} ${relation(-shownMomentSum(active, decimals), mText)} ${mText}${unit('kNm')}`)}</div>`;
    body += `<div class="sol-res">${tex(momentResult(`M_${A}`, clamp.M, decimals))}</div>`;
    const atLeft = Math.abs(clamp.x - Math.min(...result.resolved.axis.map((p) => p.x))) < 1e-9;
    const inner = atLeft ? clamp.M : -clamp.M;
    const innerTex = tex(`M = ${n(inner, decimals)}${unit('kNm')}`);
    body += `<p class="sol-note">${inner < 0
      ? tr`Im Träger wirkt damit am eingespannten Ende das Moment ${innerTex} (Zug oben, wie beim Kragarm üblich).`
      : tr`Im Träger wirkt damit am eingespannten Ende das Moment ${innerTex}.`}</p>`;
    const unknownRow = `<tr class="unknown"><td>${tr`${htmlName(`M_${A}`)} (gesucht)`}</td><td class="num">–</td><td class="num">–</td><td class="c">${senseHtml(1)}</td><td class="num">+${htmlName(`M_${A}`)}</td></tr>`;
    body += termsTable(steps.terms, decimals, unknownRow, steps.m.known);
    if (explain) {
      body += why(tr`Warum um die Einspannung ${escapeHtml(A)}?`, [
        tr`Um ${escapeHtml(A)} hat ${htmlName(`${A}_z`)} den Hebelarm 0. In der Momentensumme bleibt nur das Einspannmoment ${htmlName(`M_${A}`)} als Unbekannte – es ist ein Moment und hat keinen Hebelarm.`,
        t('Vorzeichen: im Uhrzeigersinn <span class="rot" data-rot="cw">↻</span> positiv. Kommt das Einspannmoment negativ heraus, dreht es gegen den Uhrzeigersinn <span class="rot" data-rot="ccw">↺</span>.'),
        t('<i>Typischer Fehler:</i> Das Einspannmoment vergessen oder mit einem Hebelarm multiplizieren.'),
      ]);
    }
    blocks.push(step(2, sumTitle('M', escapeHtml(A)), SENSE_HINT, body));
  }

  // 3) Kontrolle: Momentensumme um das freie Ende
  {
    const xs = result.resolved.axis.map((p) => p.x);
    const free = Math.abs(clamp.x - Math.min(...xs)) < 1e-9 ? Math.max(...xs) : Math.min(...xs);
    // im Uhrzeigersinn positiv: Lagerkraft nach oben links vom Punkt dreht rechtsherum
    let residual = clamp.M + (free - clamp.x) * clamp.Rz;
    for (const t of steps.terms) residual += -(t.x - free) * t.value;
    const ok = Math.abs(residual) < 1e-6;
    let body = `<div class="sol-eq">${tex(`\\Sigma M_{(x = ${measure(free)})} = ${n(residual, Math.max(decimals, 2))}${unit('kNm')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div><p class="sol-note">${t('Momentensumme aller Lasten, der Lagerkraft und des Einspannmoments um das freie Trägerende.')}</p>`;
    if (explain) body += why(t('Wozu die Kontrolle?'), [t('Um einen anderen Punkt gerechnet, kommen jetzt alle Kräfte und das Einspannmoment vor. Kommt 0 heraus, stimmen Lagerkraft und Einspannmoment.')]);
    blocks.push(step(3, t_('Kontrolle: ΣM = 0 (freies Ende)'), '', body));
  }
  return blocks;
}

// ---------- Durchlaufträger: Dreimomentengleichung ----------

export function continuousBlocks(result, decimals, explain) {
  const s = result.steps;
  // s.error kommt schon übersetzt aus three-moment.js
  if (!s || !s.ok) return [step(1, t_('Dreimomentengleichung'), '', `<p class="sol-error">${escapeHtml((s && s.error) || t('Nicht lösbar.'))}</p>`)];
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
    let body = `<div class="sol-eq">${tex(`\\text{${t('Unbekannte: ')}} ${unknownReactions.join(',\\ ')}\\quad (r = ${r})`)}</div>`;
    body += `<div class="sol-eq">${tex(`n = r - 2 = ${r} - 2 = ${r - 2}`)}</div>`;
    const known = supports.filter((sp) => sp.moment.kind !== 'unknown');
    const unknownList = unknownSupports.map((sp) => htmlName(`M_${sp.name}`)).join(', ');
    const knownList = known.map((sp) => (sp.moment.kind === 'zero'
      ? tr`${htmlName(`M_${sp.name}`)} = 0 (Endlager)`
      : tr`${htmlName(`M_${sp.name}`)} = ${label(sp.moment.value, decimals)} kNm (Kragarm)`)).join(', ');
    body += `<p class="sol-note">${known.length
      ? tr`Gleichgewicht liefert nur zwei Gleichungen (ΣV = 0, ΣM = 0; ohne waagrechte Lasten ist ΣH = 0 erfüllt). Das System ist <b>${r - 2}-fach statisch unbestimmt</b>. Zuerst werden deshalb die Momente über den Lagern bestimmt: unbekannt ${unknownList}; bekannt ${knownList}.`
      : tr`Gleichgewicht liefert nur zwei Gleichungen (ΣV = 0, ΣM = 0; ohne waagrechte Lasten ist ΣH = 0 erfüllt). Das System ist <b>${r - 2}-fach statisch unbestimmt</b>. Zuerst werden deshalb die Momente über den Lagern bestimmt: unbekannt ${unknownList}.`}</p>`;
    if (explain) {
      body += why(t('Warum reicht das Gleichgewicht nicht?'), [
        r - 2 === 1
          ? tr`Mit ΣV = 0 und ΣM = 0 lassen sich nur zwei Unbekannte bestimmen. Hier gibt es ${r}: ${r - 2} Lagerkraft ist „zu viel“. Welche Kräfte wirklich entstehen, hängt davon ab, wie sich der Träger verformt.`
          : tr`Mit ΣV = 0 und ΣM = 0 lassen sich nur zwei Unbekannte bestimmen. Hier gibt es ${r}: ${r - 2} Lagerkräfte sind „zu viel“. Welche Kräfte wirklich entstehen, hängt davon ab, wie sich der Träger verformt.`,
        clamps.length
          ? t('Darum nimmt man die Biegelinie dazu: Über einem Innenlager läuft der Träger durch, die Biegelinie hat links und rechts des Lagers <b>dieselbe Neigung</b> (kein Knick), und an einer Einspannung ist die Neigung 0. Jede solche Bedingung ergibt eine Gleichung für die Stützmomente – die <b>Dreimomentengleichung</b>.')
          : t('Darum nimmt man die Biegelinie dazu: Über einem Innenlager läuft der Träger durch, die Biegelinie hat links und rechts des Lagers <b>dieselbe Neigung</b> (kein Knick). Jede solche Bedingung ergibt eine Gleichung für die Stützmomente – die <b>Dreimomentengleichung</b>.'),
        t('Sind die Stützmomente bekannt, ist jedes Feld ein einfacher Balken mit bekannten Randmomenten. Dann folgen die Lagerkräfte wieder aus dem Gleichgewicht.'),
      ]);
    }
    blocks.push(step(number++, t_`Statisch unbestimmt (n = ${r - 2})`, t_('r Unbekannte, 2 Gleichgewichtsbedingungen'), body));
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
      body += `<div class="sol-eq">${tex(terms.length ? `${M(sp)} = ${signedSum(terms)} ${relation(calc, mText)} ${mText}${unit('kNm')}` : `${M(sp)} = 0${unit('kNm')}\\quad (\\text{${t('Kragarm ohne Last')}})`)}</div>`;
      body += `<p class="sol-note">${m.side === 'left'
        ? tr`Kragarm links von Lager ${escapeHtml(sp.name)}, Länge ${len(m.length)} m: Lasten mal Abstand zum Lager (bei Streckenlasten die Resultierende im Schwerpunkt).`
        : tr`Kragarm rechts von Lager ${escapeHtml(sp.name)}, Länge ${len(m.length)} m: Lasten mal Abstand zum Lager (bei Streckenlasten die Resultierende im Schwerpunkt).`}</p>`;
    }
    if (explain) {
      body += why(t('Warum ist das Kragmoment bekannt?'), [
        t('Am Kragarm gibt es kein weiteres Lager: Schneidet man ihn am Lager ab, hält allein das Moment im Träger die Lasten im Gleichgewicht. Es ist deshalb statisch bestimmt und geht als bekannter Wert in die Dreimomentengleichung.'),
        t('Lasten nach unten auf dem Kragarm ergeben Zug oben, das Stützmoment ist dann negativ.'),
      ]);
    }
    blocks.push(step(number++, t_('Kragmomente'), t_('Moment über dem Lager aus dem Kragarm'), body));
  }

  // 3) Belastungsglieder je Feld
  {
    let body = '';
    for (const span of s.spans) {
      body += `<h4 class="sol-sub">${tr`Feld ${span.number} (${escapeHtml(span.left)}–${escapeHtml(span.right)}), ${tex(`${lSym(span)} = ${len(span.l)}\\,\\text{m}`)}`}</h4>`;
      if (!span.items.length) {
        body += `<div class="sol-eq">${tex(`${Lsym(span)} = ${Rsym(span)} = 0\\quad\\text{${t('(keine Last im Feld)')}}`)}</div>`;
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
    body += `<p class="sol-note">${t('ℒ gehört zum linken, ℛ zum rechten Ende des Feldes. Teil- und Trapezlasten: ℒ = ∫ q · x · (l − x) · (2l − x) / l dx, ℛ = ∫ q · x · (l² − x²) / l dx (x ab dem linken Lager) – wie viele kleine Einzellasten q · dx.')}</p>`;
    if (explain) {
      body += why(t('Was sind Belastungsglieder?'), [
        t('Jedes Feld wird zuerst als einfacher Balken auf zwei Lagern betrachtet. Unter seinen Lasten verdreht er sich an beiden Enden; die Belastungsglieder ℒ (linkes Ende) und ℛ (rechtes Ende) sind ein Mass dafür: 6 · E · I mal der Endverdrehung.'),
        t('Für die häufigsten Fälle gibt es Tabellenwerte: Gleichlast über das ganze Feld ℒ = ℛ = q · l³ / 4, Einzellast ℒ = F · a · b · (l + b) / l und ℛ = F · a · b · (l + a) / l (a ab links, b ab rechts). Mehrere Lasten im Feld zählt man zusammen.'),
        t('Allgemein: ℒ = 6 · A₀ · b<sub>s</sub> / l und ℛ = 6 · A₀ · a<sub>s</sub> / l mit der Fläche A₀ der Momentenlinie des einfachen Balkens und dem Abstand ihres Schwerpunkts vom rechten bzw. linken Lager.'),
      ]);
    }
    blocks.push(step(number++, t_('Belastungsglieder'), t_('Felder als einfache Balken, ℒ links · ℛ rechts'), body));
  }

  // 4) Dreimomentengleichungen
  {
    let body = `<div class="sol-eq">${tex('M_{i-1}\\, l_i + 2\\, M_i\\, (l_i + l_{i+1}) + M_{i+1}\\, l_{i+1} = -\\,(\\mathcal{R}_i + \\mathcal{L}_{i+1})')}</div>`;
    if (clamps.length) body += `<p class="sol-note">${tr`An einer Einspannung (gedachtes Feld der Länge 0 davor bzw. dahinter): ${tex('2\\, M_A\\, l_1 + M_B\\, l_1 = -\\,\\mathcal{L}_1')} bzw. am rechten Ende ${tex('M_{i-1}\\, l_i + 2\\, M_i\\, l_i = -\\,\\mathcal{R}_i')}.`}</p>`;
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
      body += `<h4 class="sol-sub">${eq.kind === 'inner' ? tr`Lager ${escapeHtml(sp.name)}` : tr`Einspannung ${escapeHtml(sp.name)}`}</h4>`;
      body += `<div class="sol-eq">${tex(`${coeffTerms.join(' + ')} = ${rhsSym}`)}</div>`;
      body += `<div class="sol-eq">${tex(`${numberTerms.join(' + ')} = ${rhsNum}`)}</div>`;
      const rhsText = n(rhs, decimals);
      body += `<div class="sol-eq">${tex(`${signedSum(simplified)} ${relation(rhsCalc, rhsText)} ${rhsText}`)}</div>`;
    }
    if (explain) {
      body += explainNote(t('Für jedes Innenlager und jede Einspannung eine Gleichung: Die Biegelinie hat über dem Lager keinen Knick, beide Seiten sind dort gleich verdreht.'));
      body += why(t('Woher kommt die Gleichung?'), [
        t('Am Innenlager stossen zwei Felder zusammen. Jedes dreht sich am Lager unter seinen Lasten (Belastungsglieder) und unter den Stützmomenten an seinen Enden. Weil der Träger durchläuft, müssen beide Felder am Lager <b>gleich</b> verdreht sein – daraus entsteht genau diese Gleichung.'),
        t('Es kommen immer nur drei Momente vor: das am Lager selbst und die an den beiden Nachbarlagern. Deshalb heisst sie Dreimomentengleichung (Clapeyron). EI ist überall gleich und fällt heraus.'),
        t('Bekannte Momente (Endlager 0, Kragmomente) setzt man ein und bringt sie auf die rechte Seite.'),
      ]);
    }
    blocks.push(step(number++, t_('Dreimomentengleichungen'), t_`je Unbekannte eine Gleichung (${s.equations.length})`, body));
  }

  // 5) Stützmomente
  {
    let body = '';
    if (s.equations.length > 1) body += `<p class="sol-note">${tr`Das Gleichungssystem mit ${s.equations.length} Unbekannten auflösen (z. B. eine Gleichung nach einem Moment umstellen und in die andere einsetzen):`}</p>`;
    for (const sp of unknownSupports) body += `<div class="sol-res">${tex(supportMomentResult(`M_${sp.name}`, sp.moment.value, decimals))}</div>`;
    const known = supports.filter((sp) => sp.moment.kind !== 'unknown');
    if (known.length) body += `<p class="sol-note">${tr`Bekannt: ${known.map((sp) => `${htmlName(`M_${sp.name}`)} = ${label(sp.moment.value, decimals)} kNm`).join(', ')}.`}</p>`;
    if (explain) {
      body += why(t('Was sagen die Stützmomente?'), [
        t('Ein negatives Stützmoment heisst Zug oben: Über dem Innenlager biegt sich der Träger nach oben (wie über einer Kante). Im Feld bleibt dafür weniger positives Moment als beim einfachen Balken – das ist der Vorteil des Durchlaufträgers.'),
        clamps.length ? t('Das Einspannmoment ist das Moment im Träger direkt an der Einspannung; meist ist es ebenfalls negativ.') : '',
      ]);
    }
    blocks.push(step(number++, t_('Stützmomente'), t_('M positiv: Zug unten'), body));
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
      body += `<h4 class="sol-sub">${tr`Feld ${span.number} (${escapeHtml(span.left)}–${escapeHtml(span.right)})`}</h4>`;
      body += `<div class="sol-eq">${tex(`A_0 = ${A0},\\ B_0 = ${B0}\\,\\text{kN}\\quad\\text{${t('(einfacher Balken)')}}`)}</div>`;
      body += `<div class="sol-eq">${tex(`V_{${span.number},${span.left}} = A_0 + \\dfrac{${texName(`M_${span.right}`)} - ${texName(`M_${span.left}`)}}{${lSym(span)}} = ${A0} + \\dfrac{${mr} - ${ml}}{${l}} ${relation(Number(A0) + shift, VlText)} ${VlText}${unit('kN')}`)}</div>`;
      body += `<div class="sol-eq">${tex(`V_{${span.number},${span.right}} = B_0 - \\dfrac{${texName(`M_${span.right}`)} - ${texName(`M_${span.left}`)}}{${lSym(span)}} = ${B0} - \\dfrac{${mr} - ${ml}}{${l}} ${relation(Number(B0) - shift, VrText)} ${VrText}${unit('kN')}`)}</div>`;
    }
    body += `<h4 class="sol-sub">${t('Lagerkräfte')}</h4>`;
    for (const sp of supports) {
      // p.from: Kennung aus three-moment.js („Feld 1“, „Kragarm“) oder Name einer Last
      const parts = sp.parts.map((p) => (p.from.startsWith('Feld') ? `V_{${p.from.slice(5)},${sp.name}}` : p.from === 'Kragarm' ? `\\text{${t('Kragarm')}}` : texName(p.from)));
      const values = sp.parts.map((p, i) => (i > 0 && p.value < 0 ? `(${n(p.value, decimals)})` : n(p.value, decimals)));
      const value = sp.reaction ? sp.reaction.Rz : sp.total;
      const totalText = n(sp.total, decimals);
      const calc = sp.parts.reduce((sum, p) => sum + Number(n(p.value, decimals)), 0);
      // nur ein Anteil (Endlager): ohne die doppelte Zahl „= 28.98 = 28.98“
      body += `<div class="sol-eq">${tex(parts.length > 1 ? `${texName(`${sp.name}_z`)} = ${parts.join(' + ')} = ${values.join(' + ')} ${relation(calc, totalText)} ${totalText}${unit('kN')}` : `${texName(`${sp.name}_z`)} = ${parts.join(' + ')} = ${totalText}${unit('kN')}`)}</div>`;
      body += `<div class="sol-res">${tex(reactionTex(`${sp.name}_z`, value, decimals))}</div>`;
      if (sp.type === 'einspannung' && sp.reaction) body += `<div class="sol-res">${tex(momentResult(`M_${sp.name}`, sp.reaction.M, decimals))}<span class="sol-note-inline">${t(' (äusseres Einspannmoment, Drehsinn auf den Träger)')}</span></div>`;
    }
    if (explain) {
      body += explainNote(t('Jedes Feld wird als einfacher Balken mit seinen Lasten und den Stützmomenten an den Enden gerechnet. Ein Innenlager sammelt die Querkräfte der Felder links und rechts davon.'));
      body += why(t('Wie kommen die Lagerkräfte zustande?'), [
        t('Jedes Feld ist jetzt ein einfacher Balken mit bekannten Randmomenten. Seine Lagerkräfte sind die des einfachen Balkens (A₀, B₀) plus ein Anteil aus dem Unterschied der Randmomente: (M<sub>rechts</sub> − M<sub>links</sub>) / l. Er hebt das eine Ende so viel, wie er das andere drückt.'),
        t('Ein Innenlager bekommt Kraft aus beiden angrenzenden Feldern; dazu kommen Lasten auf einem Kragarm und Einzellasten genau auf dem Lager.'),
        t('Eine negative Lagerkraft zieht den Träger nach unten: Das Lager muss ihn festhalten (z. B. das Endlager, wenn nur das Nachbarfeld belastet ist).'),
      ]);
    }
    blocks.push(step(number++, t_('Lagerkräfte'), t_('Felder mit Randmomenten · Kräfte nach oben positiv'), body));
  }

  // 7) Kontrolle ΣV = 0
  {
    const ok = Math.abs(s.check.residual) < 1e-6;
    const names = supports.map((sp) => texName(`${sp.name}_z`)).join(' + ');
    // Lasten zusammen nach unten (positiv) oder nach oben: Vorzeichen in der Gleichung entsprechend
    const loadTerm = s.loadTotal >= 0 ? `- ${n(s.loadTotal, decimals)}` : `+ ${n(-s.loadTotal, decimals)}`;
    let body = `<div class="sol-eq">${tex(`\\Sigma V = ${names} ${loadTerm} = ${n(s.check.residual, Math.max(decimals, 2))}${unit('kN')}\\ ${ok ? '\\checkmark' : '\\times'}`)}</div>`;
    const loadText = fixed(Math.abs(s.loadTotal), decimals);
    const deviation = s.coreDeviation < 1e-9 ? t('unter 10⁻⁹') : s.coreDeviation.toExponential(1);
    body += `<p class="sol-note">${s.loadTotal >= 0
      ? tr`Summe aller Lasten: ${loadText} kN nach unten. Die Lagerkräfte stimmen mit dem Übertragungsverfahren überein (Abweichung ${deviation} kN).`
      : tr`Summe aller Lasten: ${loadText} kN nach oben. Die Lagerkräfte stimmen mit dem Übertragungsverfahren überein (Abweichung ${deviation} kN).`}</p>`;
    if (explain) body += why(t('Wozu die Kontrolle?'), [t('ΣV = 0 wurde zum Rechnen nicht benutzt: Die Lagerkräfte kommen aus den Feldern. Tragen sie zusammen genau die Lasten, sind Stützmomente und Lagerkräfte stimmig.')]);
    blocks.push(step(number++, t_('Kontrolle: ΣV = 0'), '', body));
  }
  return blocks;
}
