// Lösungsweg Fundament (Tragfähigkeit und Setzung), Schema docs/web/schema-fundament.md, Abschnitt „Lösungsweg“.
// Streifen- oder Einzelfundament auf waagrecht geschichtetem Boden, in sieben Abschnitten:
//   footGeo       Fundament und Lasten (b, l, t, V_G,k, V_Q,k, E_N,d) · Boden und Bemessungswerte (φ_d, c_d, γ)
//   footPressure  Sohlpressung (σ = V_k/(b·l), Kern, Randpressungen bzw. klaffende Fuge; nur mit Last) ·
//                 reduzierte Fläche b′ × l′ (immer: die Formel braucht sie)
//   footN         Tragfähigkeitsbeiwerte N_q, N_c, N_γ aus φ_d
//   footFactors   Form und Tiefe (s, d) · Neigungen (i, g, b) mit der Zusammenstellung je Glied c, q, γ
//   footSigma     Überlagerung σ′_t und Wichte γ₂ · die drei Glieder und σ_f
//   footProof     Widerstand R_N,d und Höchstlast E_d,max, E_k,max · Nachweis E_N,d ≤ R_N,d (nur mit Last)
//   footSettle    Setzungsbeiwert J_s am Punkt K · Sohldruck und Setzung (nur mit z_s und Last)
// Bausteine aus shared/steps.js, Hilfen aus solution-base.js, Abschnittstitel aus solution-parts.js. Läuft ohne DOM
// (Node-Tests: tests-solution-footing.js).
//
// footingSolution(model, ft, { mode, decimals, start, lang, sketch }) → { html, steps }
//   ft     Ergebnis von computeFooting (footing.js); alle Ergebnisse kommen von dort, hier wird nur gezeigt und mit den
//          gezeigten Zahlen nachgerechnet (relation() setzt „=“ oder „≈“). Die Eingaben, die ft nicht mitführt
//          (Beiwerte γ_G … γ_R, α, β, GWS, Schichten, z_s), liest footingInput(model) wie der Rechenkern.
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() und .sol-details per CSS aus, Erklärt hängt
//          why()-Boxen an
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern
//   lang   Sprache des Aufrufs: Die Texte entstehen mit L() in der geltenden Sprache; app.js setzt sie selbst
//   sketch Stil der Skizzen (wird angenommen; Skizzen im Lösungsweg hat das Fundament noch keine)
//
// Schritte ohne Inhalt entfallen: ohne Last keine Sohlpressung, kein Nachweis und keine Setzung (Widerstand und
// Höchstlast bleiben), ohne z_s keine Setzung. Streifen: Lasten und Widerstand je Meter (kN/m). Die Hinweise des
// Rechenkerns (ft.warnings) stehen in dem Schritt, zu dem sie gehören; unbekannte am Schluss.
//
// Zahlen: Eingaben ohne Informationsverlust (γ, φ, c, q, V, Winkel wie eingegeben; b, l, t, e, z mit length),
// gerechnete Längen (b′, l′, A′, a) wie die Eingaben ohne Informationsverlust, Kern und Vergleiche mit
// max(3, decimals), Kräfte, Spannungen und Setzungen in cm mit decimals (bei 0/1 Stellen drei gültige Ziffern),
// φ_d mit 2 Stellen, Neigungsmass m und u mit max(4, decimals), N mit max(2, decimals), Korrekturfaktoren, arctan, J_s und γ_F mit max(3, decimals), im Nachweis
// so viele, dass Zahl und Urteil zusammenpassen (verdict.js).
import { L } from './i18n.js';
import { message } from './messages.js';
import { verdictTexts, footingMaxLoadNote, footingNotChecked } from './verdict.js';
import { GAMMA_W } from './model.js';
import { footingInput, influenceK } from './footing.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { note, given, why, underlined, unit, relation, checkMark, ratioText, percentText } from '../shared/steps.js';
import { eq, res, tx, hold, plainNum, factorText, stepText, solutionContext, addStep, closeLast, finish } from './solution-base.js';
import { withTerms, termsFor } from './terms.js';

// Abschnitte des Lösungswegs (Schlüssel in solution-parts.js)
export const FOOTING_PARTS = ['footGeo', 'footPressure', 'footN', 'footFactors', 'footSigma', 'footProof', 'footSettle'];

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const RAD = Math.PI / 180;
const tanD = (value) => Math.tan(Number(value) * RAD);
const sinD = (value) => Math.sin(Number(value) * RAD);
const num = (text) => Number(String(text).replace('−', '-'));
const isOne = (value) => Math.abs(value - 1) < 1e-12;
// Zahl in HTML (Tabellen, Fliesstext): Minus als „−“
const htmlNum = (text) => String(text).replace(/^-/, '−');
// Formelzeichen im Fliesstext mit tiefgestelltem Index (wie tx() in solution-base.js), für fertige Texte
const subscripts = (html) => html.replace(/([A-Za-zΑ-Ωα-ω′]+)_([A-Za-z0-9α-ω]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>');
const msgList = (items, decimals) => items.map((item) => subscripts(escapeHtml(message(item, { decimals })))).join('<br>');
const sub = (html) => `<p class="sol-sub">${html}</p>`;
// Zeile mit Urteil (Leiste und Ergebnisspalte, js/solution-ui.js)
const verdictRow = (html, ok) => `<div data-verdict="${ok ? 'ok' : 'bad'}">${html}</div>`;

// ---------- Tabellen ----------
const th = (html, numeric = true) => `<th${numeric ? ' class="num"' : ''}>${html}</th>`;
const td = (html, numeric = true) => `<td${numeric ? ' class="num"' : ''}>${html}</td>`;
const tableHtml = (cls, head, rows, foot = '') => `<div class="gb-table-wrap"><table class="sol-table ${cls}"><thead><tr>${head.join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
// Einheitenzeile unter einer Tabelle (HTML aus tx(): maskiert, Indizes tiefgestellt)
const unitsLine = (html) => `<p class="gb-muted gb-table-units">${html}</p>`;

// ---------- Zahlen und Zeichen ----------

function formats(ctx) {
  const d = ctx.d;
  const m = ctx.mid;
  const m3 = Math.max(3, d);
  const force = (v) => (d >= 2 ? fixed(v, d) : stepText(v, d));
  // Setzung in m: zwei Stellen mehr als der cm-Wert, mindestens 4 – nie gröber (Prüfrunde 10.12.2026: „0.0081 m = 0.806 cm“)
  const meter = (v) => {
    const cm = force(v * 100);
    const dot = cm.indexOf('.');
    return fixed(v, Math.max(4, d + 2, (dot < 0 ? 0 : cm.length - dot - 1) + 2));
  };
  return {
    input: (v) => length(v, d), // b, l, t, e, z (Eingaben)
    len: (v) => length(v, d), // gerechnete Längen b′, l′, A′, a (ohne Informationsverlust bis 3 Stellen)
    len3: (v) => fixed(v, m3), // Kern, Vergleiche der Ausmitte
    force, // Lasten [kN, kN/m], Spannungen [kN/m²], Wichten, s [cm]
    // N_q, N_c, N_γ; kleine Werte (N_γ bei kleinem φ_d) mit zwei gültigen Stellen (Prüfrunde 5, O1: „0.01“ statt 0.0085)
    coef: (v) => fixed(v, Number.isFinite(v) && v > 0 && v < 0.1 ? Math.max(m, Math.ceil(-Math.log10(v)) + 1) : m),
    fac: (v) => fixed(v, m3), // Korrekturfaktoren, arctan, J_s, γ_F, Produkte Π
    angle: (v) => fixed(v, 2), // φ_d
    incl: (v) => fixed(v, Math.max(4, d)), // Neigungsmass m, u
    meter, // Setzung in m
  };
}

// Ergebniszeile „lhs = Formel = Zahlen (=|≈) Wert“; ohne final als Zwischenwert (nicht unterstrichen).
// u: Einheit ('kN/m^2' …) oder '°'
function line(lhs, formula, numbers, shown, u, calc, final = true) {
  const suffix = u === '°' ? '^\\circ' : u ? unit(u) : '';
  const value = `${shown}${suffix}`;
  const parts = [lhs];
  if (formula) parts.push(formula);
  if (numbers) parts.push(hold(numbers));
  const rel = numbers || formula ? relation(calc, shown) : '=';
  return `${parts.join(' = ')} ${rel} ${final ? underlined(value) : value}`;
}

// Summe gezeigter Zahlen „a + b - c“ → { tex, calc }
function sumOf(texts) {
  let out = '';
  let calc = 0;
  texts.forEach((text, i) => {
    const negative = String(text).startsWith('-') && Number(text) !== 0;
    const abs = negative ? String(text).slice(1) : String(text);
    calc += negative ? -Number(abs) : Number(abs);
    if (i === 0) out = negative ? `-${abs}` : abs;
    else out += negative ? ` - ${abs}` : ` + ${abs}`;
  });
  return { tex: out || '0', calc };
}

// Anzahl Nachkommastellen eines gezeigten Werts
const decimalsOf = (text) => (String(text).split('.')[1] || '').length;

// Hinweise des Rechenkerns an ihrer Stelle (jeder nur einmal)
function warnHtml(ctx, codes) {
  const list = ctx.warnings.filter((w) => w && codes.includes(w.code) && !ctx.placed.has(w));
  list.forEach((w) => ctx.placed.add(w));
  return list.length ? given(msgList(list, ctx.d)) : '';
}

const hintStep = (ctx, title, html) => addStep(ctx, title, given(html));

// Aufzählung der Faktoren, die 1 sind: [[de, en], …] → eine Zeile
function onesLine(ones) {
  if (!ones.length) return '';
  return given(tx(`Gleich 1: ${ones.map((o) => o[0]).join('; ')}.`, `Equal to 1: ${ones.map((o) => o[1]).join('; ')}.`));
}

// Zeichen des Grundwasserspiegels in Formeln
const zGws = () => `z_{\\text{${L('GWS', 'GWL')}}}`;

// ---------- Fundament und Boden ----------

function footingStep(ctx, ft, inp) {
  const f = ctx.f;
  const dm = ft.dims;
  const ld = ft.loads;
  const fU = ctx.fU;
  const b = f.input(dm.b);
  const t = f.input(dm.t);
  let body = note(ft.strip
    ? tx('Streifenfundament: Lasten und Widerstand gelten je Meter Fundamentlänge (kN/m).', 'Strip footing: loads and resistance are given per metre of footing length (kN/m).')
    : tx('Einzelfundament mit der Grundfläche b × l; b ist die kürzere Seite.', 'Pad footing with the base area b × l; b is the shorter side.'));
  body += given(ft.strip
    ? tx(`Streifenfundament, Breite b = ${b} m, Einbindetiefe t = ${t} m (Sohle unter OK Gelände).`, `Strip footing, width b = ${b} m, embedment depth t = ${t} m (base below ground level).`)
    : tx(`Einzelfundament b × l = ${b} m × ${f.input(dm.l)} m, Einbindetiefe t = ${t} m (Sohle unter OK Gelände).`, `Pad footing b × l = ${b} m × ${f.input(dm.l)} m, embedment depth t = ${t} m (base below ground level).`));
  body += warnHtml(ctx, ['ftSidesSwapped']);
  const VG = plainNum(ld.VG);
  const VQ = plainNum(ld.VQ);
  body += given(tx(
    `Lasten (charakteristisch, lotrecht): ständig V_G,k = ${VG} ${fU} (mit dem Eigengewicht von Fundament und Überschüttung), veränderlich V_Q,k = ${VQ} ${fU}.`,
    `Loads (characteristic, vertical): permanent V_G,k = ${VG} ${fU} (including the self-weight of footing and backfill), variable V_Q,k = ${VQ} ${fU}.`,
  ));
  const de = [];
  const en = [];
  if (dm.eb > 0) {
    de.push(`Ausmitte e_b = ${f.input(dm.eb)} m in Richtung b`);
    en.push(`eccentricity e_b = ${f.input(dm.eb)} m in direction b`);
  }
  if (!ft.strip && dm.el > 0) {
    de.push(`Ausmitte e_l = ${f.input(dm.el)} m in Richtung l`);
    en.push(`eccentricity e_l = ${f.input(dm.el)} m in direction l`);
  }
  if (ld.deltaR > 0) {
    de.push(`Lastneigung δ_R = ${plainNum(ld.deltaR)}° gegen die Lotrechte (in Richtung ${inp.swapped ? 'l' : 'b'})`);
    en.push(`load inclination δ_R = ${plainNum(ld.deltaR)}° from the vertical (in direction ${inp.swapped ? 'l' : 'b'})`);
  }
  if (inp.alpha > 0) {
    de.push(`Sohlneigung α = ${plainNum(inp.alpha)}° (die Sohle steigt ${ld.deltaR > 0 ? 'in Richtung der Lastneigung' : 'in der Skizze nach rechts'} an; ${inp.swapped ? 'l' : 'b'} waagrecht, t an der höheren Kante gemessen)`);
    en.push(`base inclination α = ${plainNum(inp.alpha)}° (the base rises ${ld.deltaR > 0 ? 'in the direction of the load inclination' : 'to the right in the sketch'}; ${inp.swapped ? 'l' : 'b'} measured horizontally, t at the higher edge)`);
  }
  if (inp.beta > 0) {
    de.push(`Geländeneigung β = ${plainNum(inp.beta)}° (das Gelände fällt vom Fundament weg)`);
    en.push(`ground inclination β = ${plainNum(inp.beta)}° (the ground falls away from the footing)`);
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (de.length) body += given(tx(`${cap(de.join('; '))}.`, `${cap(en.join('; '))}.`));
  else body += note(tx('Die Last steht mittig und lotrecht, Sohle und Gelände sind waagrecht.', 'The load is concentric and vertical, base and ground are horizontal.'));
  const gG = factorText(inp.gammaG);
  const gQ = factorText(inp.gammaQ);
  body += given(tx(`Teilsicherheitsbeiwerte γ_G = ${gG}, γ_Q = ${gQ}.`, `Partial factors γ_G = ${gG}, γ_Q = ${gQ}.`));
  if (ld.Vk > 0) {
    const Vk = plainNum(ld.Vk);
    if (ld.VG > 0 && ld.VQ > 0) body += eq(line('V_k', 'V_{G,k} + V_{Q,k}', `${VG} + ${VQ}`, Vk, fU, num(VG) + num(VQ), false));
    else body += eq(`V_k = ${ld.VG > 0 ? 'V_{G,k}' : 'V_{Q,k}'} = ${Vk}${unit(fU)}`);
    const terms = [];
    const nums = [];
    let calc = 0;
    if (ld.VG > 0) {
      terms.push('\\gamma_G \\cdot V_{G,k}');
      nums.push(`${gG} \\cdot ${VG}`);
      calc += num(gG) * num(VG);
    }
    if (ld.VQ > 0) {
      terms.push('\\gamma_Q \\cdot V_{Q,k}');
      nums.push(`${gQ} \\cdot ${VQ}`);
      calc += num(gQ) * num(VQ);
    }
    const Vd = f.force(ld.Vd);
    body += res(line('E_{N,d} = V_d', terms.join(' + '), nums.join(' + '), Vd, fU, calc));
    if (ld.deltaR > 0) {
      const dR = plainNum(ld.deltaR);
      body += eq(line('H_d', 'V_d \\cdot \\tan\\delta_R', `${Vd} \\cdot \\tan ${dR}^\\circ`, f.force(ld.Hd), fU, num(Vd) * tanD(dR), false));
    }
    body += warnHtml(ctx, ['ftNoPermanent']);
    body += note(tx(
      'Sohldruck und Setzung rechnen mit den charakteristischen Lasten (V_k), der Nachweis der Tragfähigkeit mit dem Bemessungswert E_N,d.',
      'Base pressure and settlement use the characteristic loads (V_k), the bearing capacity check uses the design value E_N,d.',
    ));
  } else {
    body += given(tx(
      'Keine Last eingegeben: Gerechnet werden der Widerstand und die Höchstlast, aber kein Nachweis und keine Setzung.',
      'No load entered: the resistance and the maximum load are calculated, but no check and no settlement.',
    ));
  }
  if (ctx.explain) {
    body += why(tx('Warum zwei Lastniveaus?', 'Why two load levels?'), [
      tx('Sohldruck und Setzung beschreiben das Fundament im Gebrauch: Dafür zählen die Lasten, wie sie wirklich auftreten (charakteristisch). Der Nachweis der Tragfähigkeit fragt nach dem Bruch: Dort werden die Lasten mit γ_G und γ_Q vergrössert und die Festigkeit des Bodens verkleinert.',
        'Base pressure and settlement describe the footing in service: they use the loads as they actually occur (characteristic). The bearing capacity check is about failure: there the loads are increased by γ_G and γ_Q and the strength of the soil is reduced.'),
    ]);
  }
  addStep(ctx, L('Fundament und Lasten', 'Footing and loads'), body);
}

function soilStep(ctx, ft, inp) {
  const f = ctx.f;
  const so = ft.soil;
  const settle = inp.zs !== null;
  let body = note(tx(
    'Die Schichten liegen waagrecht und zählen ab OK Gelände nach unten; die unterste reicht unbegrenzt weiter.',
    'The layers are horizontal and count downward from ground level; the lowest one continues without limit.',
  ));
  const rows = inp.layers.map((layer) => {
    const base = layer.nr === so.nr;
    const depth = `${htmlNum(f.input(layer.top))} – ${finite(layer.bottom) ? htmlNum(f.input(layer.bottom)) : '∞'}`;
    const cells = [td(base ? `<strong>${layer.nr}</strong>` : String(layer.nr), false), td(depth), td(plainNum(layer.gamma)), td(plainNum(layer.phi)), td(plainNum(layer.c))];
    if (settle) cells.push(td(finite(layer.ME) && layer.ME > 0 ? plainNum(layer.ME) : '–'));
    return `<tr${base ? ' class="gb-sol-base"' : ''}>${cells.join('')}</tr>`;
  });
  const head = [th(escapeHtml(L('Schicht', 'Layer')), false), th(escapeHtml(L('Tiefe', 'Depth'))), th('γ'), th('φ<sub>k</sub>'), th('c<sub>k</sub>')];
  if (settle) head.push(th('M<sub>E</sub>'));
  body += tableHtml('gb-sol-foot-layers', head, rows);
  body += unitsLine(tx(
    `Tiefe unter OK Gelände in m, γ in kN/m³ (Gesamtwichte), φ in °, c in kN/m²${settle ? ', M_E in MN/m²' : ''}`,
    `Depth below ground level in m, γ in kN/m³ (total unit weight), φ in °, c in kN/m²${settle ? ', M_E in MN/m²' : ''}`,
  ));
  const gw = plainNum(GAMMA_W);
  body += given(inp.gws !== null
    ? tx(`Grundwasserspiegel z_GWS = ${f.input(inp.gws)} m unter OK Gelände (γ_w = ${gw} kN/m³).`, `Groundwater level z_GWL = ${f.input(inp.gws)} m below ground level (γ_w = ${gw} kN/m³).`)
    : tx('Kein Grundwasser.', 'No groundwater.'));
  if (inp.q > 0) {
    body += given(tx(`Auflast neben dem Fundament q = ${plainNum(inp.q)} kN/m² (zählt in σ′_t).`, `Surcharge next to the footing q = ${plainNum(inp.q)} kN/m² (counts in σ′_t).`));
  }
  const boundary = inp.layers.some((layer) => layer.nr > 1 && Math.abs(layer.top - inp.t) < 1e-9);
  const t = f.input(ft.dims.t);
  body += given(tx(
    `An der Sohle (Tiefe t = ${t} m) liegt Schicht ${so.nr}${boundary ? ' (an der Schichtgrenze zählt die untere)' : ''}: γ = ${plainNum(so.gamma)} kN/m³, φ_k = ${plainNum(so.phiK)}°, c_k = ${plainNum(so.cK)} kN/m².`,
    `At the base (depth t = ${t} m) lies layer ${so.nr}${boundary ? ' (at the layer boundary the lower one counts)' : ''}: γ = ${plainNum(so.gamma)} kN/m³, φ_k = ${plainNum(so.phiK)}°, c_k = ${plainNum(so.cK)} kN/m².`,
  ));
  const gPhi = factorText(inp.gammaPhi);
  const gC = factorText(inp.gammaC);
  const gGam = factorText(inp.gammaGamma);
  body += given(tx(`Teilsicherheitsbeiwerte γ_φ = ${gPhi}, γ_c = ${gC}, γ_γ = ${gGam}.`, `Partial factors γ_φ = ${gPhi}, γ_c = ${gC}, γ_γ = ${gGam}.`));
  if (so.phiK > 0) {
    const phiK = plainNum(so.phiK);
    body += res(line('\\varphi_d', '\\arctan\\dfrac{\\tan\\varphi_k}{\\gamma_\\varphi}', `\\arctan\\dfrac{\\tan ${phiK}^\\circ}{${gPhi}}`, f.angle(so.phiD), '°', Math.atan(tanD(phiK) / num(gPhi)) / RAD));
  } else {
    body += given(tx('φ_k = 0 (undrainiert, c_u als c): φ_d = 0.', 'φ_k = 0 (undrained, c_u as c): φ_d = 0.'));
    body += res(`\\varphi_d = ${underlined('0^\\circ')}`);
  }
  if (so.cK > 0) {
    body += res(line('c_d', '\\dfrac{c_k}{\\gamma_c}', `\\dfrac{${plainNum(so.cK)}}{${gC}}`, f.force(so.cD), 'kN/m^2', num(plainNum(so.cK)) / num(gC)));
  } else {
    body += res(`c_d = \\dfrac{c_k}{\\gamma_c} = ${hold(`\\dfrac{0}{${gC}}`)} = ${underlined(`0${unit('kN/m^2')}`)}`);
  }
  if (isOne(inp.gammaGamma)) {
    body += given(tx(`Wichten: γ_d = γ / γ_γ. Mit γ_γ = ${gGam} bleiben sie, wie sie sind (γ_d = γ).`, `Unit weights: γ_d = γ / γ_γ. With γ_γ = ${gGam} they stay as they are (γ_d = γ).`));
  } else {
    body += eq(line('\\gamma_d', '\\dfrac{\\gamma}{\\gamma_\\gamma}', `\\dfrac{${plainNum(so.gamma)}}{${gGam}}`, f.force(so.gammaD), 'kN/m^3', so.gamma / num(gGam), false));
    body += note(tx('Alle Wichten (auch über der Sohle) werden durch γ_γ geteilt.', 'All unit weights (also above the base) are divided by γ_γ.'));
  }
  if (ctx.explain) {
    body += why(tx('Wie wirken γ_φ und γ_c?', 'How do γ_φ and γ_c work?'), [
      tx('γ_φ teilt tan φ, nicht den Winkel selbst: φ_d = arctan(tan φ_k / γ_φ). γ_c teilt die Kohäsion. So steckt ein Teil der Sicherheit in der Festigkeit des Bodens; die Beiwerte N und die Korrekturfaktoren werden mit φ_d gerechnet.',
        'γ_φ divides tan φ, not the angle itself: φ_d = arctan(tan φ_k / γ_φ). γ_c divides the cohesion. In this way part of the safety lies in the strength of the soil; the factors N and the correction factors are calculated with φ_d.'),
    ]);
  }
  addStep(ctx, L('Boden und Bemessungswerte', 'Soil and design values'), body);
}

// ---------- Sohldruck ----------

// Kern, Randpressungen bzw. klaffende Fuge in einer Richtung (einachsig mit allen Zeilen, zweiachsig nur der Kern)
function directionHtml(ctx, ft, item, sigma, biaxial) {
  const f = ctx.f;
  const dir = item.dir === 'l' ? 'l' : 'b';
  const other = dir === 'b' ? 'l' : 'b';
  const e = f.input(item.e);
  const side = f.input(item.side);
  const Vk = plainNum(ft.loads.Vk);
  let out = biaxial ? sub(tx(`Richtung ${dir}: e_${dir} = ${e} m`, `Direction ${dir}: e_${dir} = ${e} m`)) : '';
  const kern = f.len3(item.kern);
  out += eq(line(`\\dfrac{${dir}}{6}`, '', `\\dfrac{${side}}{6}`, kern, 'm', num(side) / 6, false));
  const core = verdictTexts(item.e, item.kern, item.inCore, ctx.m3, 'le');
  if (item.inCore) {
    out += res(`e_${dir} = ${underlined(core.value)} \\le \\dfrac{${dir}}{6} = ${core.limit}${unit('m')}${checkMark(true)}`);
    if (biaxial) return out;
    out += note(tx('Die Resultierende liegt im Kern: Die ganze Sohle ist gedrückt, der Sohldruck ist trapezförmig. σ₁ wirkt am Rand auf der Seite der Ausmitte, σ₂ am anderen Rand.',
      'The resultant lies within the kern: the whole base is in compression, the base pressure is trapezoidal. σ₁ acts at the edge on the side of the eccentricity, σ₂ at the other edge.'));
    const r = (6 * num(e)) / num(side);
    const frac = `\\dfrac{6 \\cdot ${e}}{${side}}`;
    out += res(line('\\sigma_1', `\\sigma \\cdot \\left(1 + \\dfrac{6 e_${dir}}{${dir}}\\right)`, `${sigma} \\cdot \\left(1 + ${frac}\\right)`, f.force(item.sigma1), 'kN/m^2', num(sigma) * (1 + r)));
    out += res(line('\\sigma_2', `\\sigma \\cdot \\left(1 - \\dfrac{6 e_${dir}}{${dir}}\\right)`, `${sigma} \\cdot \\left(1 - ${frac}\\right)`, f.force(item.sigma2), 'kN/m^2', Math.max(0, num(sigma) * (1 - r))));
    return out;
  }
  out += res(`e_${dir} = ${underlined(core.value)} > \\dfrac{${dir}}{6} = ${core.limit}${unit('m')}`);
  if (biaxial) return out;
  out += given(tx(
    'Die Resultierende liegt ausserhalb des Kerns: Die Fuge klafft. Der Boden nimmt keinen Zug auf; gedrückt bleibt ein Dreieck. a ist der Abstand der Resultierenden vom gedrückten Rand; sie sitzt im Schwerpunkt des Dreiecks, darum ist die gedrückte Breite 3a.',
    'The resultant lies outside the kern: the joint opens. The soil takes no tension; only a triangle stays in compression. a is the distance of the resultant from the compressed edge; it sits at the centroid of the triangle, hence the compressed width is 3a.',
  ));
  const half = f.len(item.side / 2);
  const a = f.len(item.a);
  out += eq(line('a', `\\dfrac{${dir}}{2} - e_${dir}`, `${half} - ${e}`, a, 'm', num(half) - num(e), false));
  const contact = `${dir}_{\\text{${L('Druck', 'contact')}}}`;
  const c = f.len(item.contact);
  out += eq(line(contact, '3a', `3 \\cdot ${a}`, c, 'm', 3 * num(a), false));
  const sigma1 = f.force(item.sigma1);
  if (ft.strip) {
    out += res(line('\\sigma_1', '\\dfrac{2 V_k}{3a}', `\\dfrac{2 \\cdot ${Vk}}{3 \\cdot ${a}}`, sigma1, 'kN/m^2', (2 * num(Vk)) / (3 * num(a))));
  } else {
    const cross = f.input(dir === 'b' ? ft.dims.l : ft.dims.b);
    out += res(line('\\sigma_1', `\\dfrac{2 V_k}{3a \\cdot ${other}}`, `\\dfrac{2 \\cdot ${Vk}}{3 \\cdot ${a} \\cdot ${cross}}`, sigma1, 'kN/m^2', (2 * num(Vk)) / (3 * num(a) * num(cross))));
  }
  out += res(`\\sigma_2 = ${underlined(`0${unit('kN/m^2')}`)}`);
  const ok = Boolean(ft.pressure.halfOk);
  const third = verdictTexts(item.e, item.side / 3, ok, ctx.m3, 'le');
  out += res(`e_${dir} = ${underlined(third.value)} ${ok ? '\\le' : '>'} \\dfrac{${dir}}{3} = ${third.limit}${unit('m')}${checkMark(ok)}`);
  out += given(tx(
    'Regel: Die Fuge darf höchstens bis zur Mitte der Sohle klaffen – die gedrückte Breite 3a ist mindestens die halbe Seite, gleichbedeutend mit e ≤ Seite/3.',
    'Rule: the joint may open at most up to the middle of the base – the compressed width 3a is at least half the side, equivalent to e ≤ side/3.',
  ));
  return out;
}

// Zweiachsige Ausmitte: Kern der Rechteckfläche (Raute) bzw. klaffende Ecke
function biaxialHtml(ctx, ft, sigma) {
  const f = ctx.f;
  const dm = ft.dims;
  const p = ft.pressure;
  const bx = p.biaxial;
  const eb = f.input(dm.eb);
  const el = f.input(dm.el);
  const b = f.input(dm.b);
  const l = f.input(dm.l);
  let out = sub(tx('Beide Ausmitten zusammen', 'Both eccentricities together'));
  const u = (6 * dm.eb) / dm.b + (6 * dm.el) / dm.l;
  const uS = f.fac(u);
  const formula = '\\dfrac{6 e_b}{b} + \\dfrac{6 e_l}{l}';
  const numbers = `\\dfrac{6 \\cdot ${eb}}{${b}} + \\dfrac{6 \\cdot ${el}}{${l}}`;
  const calc = (6 * num(eb)) / num(b) + (6 * num(el)) / num(l);
  if (bx.inCore) {
    out += res(`${line(formula, '', numbers, uS, '', calc)} \\le 1${checkMark(true)}`);
    out += given(tx(
      'Die Resultierende liegt im Kern der Rechteckfläche (einer Raute mit den Spitzen auf b/6 und l/6): Die ganze Sohle ist gedrückt. Der grösste und der kleinste Sohldruck wirken in zwei gegenüberliegenden Ecken.',
      'The resultant lies within the kern of the rectangle (a rhombus with its corners at b/6 and l/6): the whole base is in compression. The largest and the smallest base pressure act at two opposite corners.',
    ));
    const corners = bx.corners || {};
    out += res(line('\\sigma_{\\max}', `\\sigma \\cdot \\left(1 + ${formula}\\right)`, `${sigma} \\cdot (1 + ${uS})`, f.force(corners.max), 'kN/m^2', num(sigma) * (1 + num(uS))));
    out += res(line('\\sigma_{\\min}', `\\sigma \\cdot \\left(1 - \\left(${formula}\\right)\\right)`, `${sigma} \\cdot (1 - ${uS})`, f.force(corners.min), 'kN/m^2', Math.max(0, num(sigma) * (1 - num(uS)))));
    return out;
  }
  out += res(`${line(formula, '', numbers, uS, '', calc)} > 1`);
  out += given(tx(
    'Die Resultierende liegt ausserhalb des Kerns: Eine Ecke der Sohle hebt ab (klaffende Fuge). Der grösste Sohldruck in der Ecke ist dann nicht gerechnet; Werte am Rand je Richtung wären nicht der grösste. Die Fuge darf höchstens bis zum Schwerpunkt der Sohle reichen.',
    'The resultant lies outside the kern: one corner of the base lifts off (open joint). The largest base pressure in the corner is then not calculated; edge values for each direction would not be the largest. The joint may reach at most to the centroid of the base.',
  ));
  const ok = Boolean(p.halfOk);
  const ratio = (dm.eb / dm.b) ** 2 + (dm.el / dm.l) ** 2;
  const shown = verdictTexts(ratio, 1 / 9, ok, ctx.m3, 'le');
  const rcalc = (num(eb) / num(b)) ** 2 + (num(el) / num(l)) ** 2;
  out += res(`\\left(\\dfrac{e_b}{b}\\right)^2 + \\left(\\dfrac{e_l}{l}\\right)^2 = ${hold(`\\left(\\dfrac{${eb}}{${b}}\\right)^2 + \\left(\\dfrac{${el}}{${l}}\\right)^2`)} ${relation(rcalc, shown.value)} ${underlined(shown.value)} ${ok ? '\\le' : '>'} \\dfrac{1}{9} = ${shown.limit}${checkMark(ok)}`);
  return out;
}

function pressureStep(ctx, ft) {
  const p = ft.pressure;
  const f = ctx.f;
  const dm = ft.dims;
  const Vk = plainNum(ft.loads.Vk);
  const b = f.input(dm.b);
  const dirs = Array.isArray(p.dirs) ? p.dirs : [];
  const centric = !dirs.length;
  const sigma = f.force(p.sigma);
  let body = note(tx(
    'Der Sohldruck zeigt, wie die Last auf den Boden drückt. Er wird mit den charakteristischen Lasten gerechnet (ohne Teilsicherheitsbeiwerte).',
    'The base pressure shows how the load presses on the soil. It is calculated with the characteristic loads (without partial factors).',
  ));
  const sigmaLine = ft.strip
    ? line('\\sigma', '\\dfrac{V_k}{b}', `\\dfrac{${Vk}}{${b}}`, sigma, 'kN/m^2', num(Vk) / num(b), centric)
    : line('\\sigma', '\\dfrac{V_k}{b \\cdot l}', `\\dfrac{${Vk}}{${b} \\cdot ${f.input(dm.l)}}`, sigma, 'kN/m^2', num(Vk) / (num(b) * num(f.input(dm.l))), centric);
  body += centric ? res(sigmaLine) : eq(sigmaLine);
  if (centric) {
    body += note(tx('Die Last steht mittig: Der Sohldruck ist über die ganze Sohle gleich gross.', 'The load is concentric: the base pressure is the same over the whole base.'));
  } else {
    const biaxial = dirs.length > 1 && Boolean(p.biaxial);
    for (const item of dirs) body += directionHtml(ctx, ft, item, sigma, biaxial);
    if (biaxial) body += biaxialHtml(ctx, ft, sigma);
  }
  body += warnHtml(ctx, ['ftGapOverHalf']);
  if (ctx.explain) {
    body += why(tx('Kern und klaffende Fuge', 'Kern and open joint'), [
      tx('Liegt die Resultierende im mittleren Drittel der Sohle (e ≤ b/6), ist die ganze Sohle gedrückt und der Sohldruck trapezförmig. Liegt sie weiter aussen, entstünde am anderen Rand Zug; der Boden nimmt keinen Zug auf, die Fuge klafft und der Druck verteilt sich als Dreieck über die Länge 3a. Dabei ist a der Abstand der Resultierenden vom gedrückten Rand.',
        'If the resultant lies in the middle third of the base (e ≤ b/6), the whole base is in compression and the base pressure is trapezoidal. If it lies further out, tension would occur at the other edge; the soil takes no tension, the joint opens and the pressure spreads as a triangle over the length 3a. Here a is the distance of the resultant from the compressed edge.'),
    ]);
  }
  addStep(ctx, L('Sohldruck aus der Last', 'Base pressure from the load'), body); // nicht wie der Abschnitt
}

function areaStep(ctx, ft) {
  const f = ctx.f;
  const dm = ft.dims;
  const eccentric = dm.eb > 0 || (!ft.strip && dm.el > 0);
  let body = (eccentric ? note : given)(eccentric
    ? tx('Die Tragfähigkeitsformel gilt für eine mittige Last. Bei Ausmitte rechnet man mit der reduzierten Fläche, in deren Schwerpunkt die Last steht: Jede Seite wird um die doppelte Ausmitte kürzer.',
      'The bearing capacity formula applies to a concentric load. With eccentricity the effective area is used, at whose centroid the load acts: each side becomes shorter by twice the eccentricity.')
    : tx('Die Last steht mittig: Die ganze Sohle trägt, die reduzierte Fläche ist die ganze Fläche.', 'The load is concentric: the whole base carries, the effective area is the whole area.'));
  body += given(tx('Reduzierte Breite b′ und Länge l′ (auch b̄ und l̄ geschrieben).', 'Effective width b′ and length l′ (also written b̄ and l̄).'));
  const b = f.input(dm.b);
  const bE = f.len(dm.bEff);
  if (dm.eb > 0) {
    const eb = f.input(dm.eb);
    body += res(line("b'", 'b - 2 e_b', `${b} - 2 \\cdot ${eb}`, bE, 'm', num(b) - 2 * num(eb)));
  } else {
    body += res(`b' = b = ${underlined(`${bE}${unit('m')}`)}`);
  }
  let lE = '1';
  if (ft.strip) {
    body += given(tx('Streifen: je Meter Länge, l′ = l = 1 m.', 'Strip: per metre of length, l′ = l = 1 m.'));
  } else if (dm.el > 0) {
    lE = f.len(dm.lEff);
    const l = f.input(dm.l);
    const el = f.input(dm.el);
    body += res(line("l'", 'l - 2 e_l', `${l} - 2 \\cdot ${el}`, lE, 'm', num(l) - 2 * num(el)));
  } else {
    lE = f.len(dm.lEff);
    body += res(`l' = l = ${underlined(`${lE}${unit('m')}`)}`);
  }
  const A = f.len(dm.AEff);
  body += res(ft.strip
    ? line("A'", "b' \\cdot 1\\,\\text{m}", '', A, 'm^2', num(bE))
    : line("A'", "b' \\cdot l'", `${bE} \\cdot ${lE}`, A, 'm^2', num(bE) * num(lE)));
  if (ft.pressure && eccentric) {
    const Vk = plainNum(ft.loads.Vk);
    body += eq(line("\\sigma'", "\\dfrac{V_k}{A'}", `\\dfrac{${Vk}}{${A}}`, f.force(ft.pressure.sigmaEff), 'kN/m^2', num(Vk) / num(A), false));
    body += note(tx('σ′ ist der mittlere Sohldruck auf der reduzierten Fläche.', 'σ′ is the mean base pressure on the effective area.'));
  }
  if (dm.effSwapped) {
    body += warnHtml(ctx, ['ftEffSwapped']);
    body += res(`b' = ${underlined(`${f.len(dm.bForm)}${unit('m')}`)},\\qquad l' = ${underlined(`${f.len(dm.lForm)}${unit('m')}`)}`);
    body += note(tx('Ab hier ist b′ die kürzere Seite der reduzierten Fläche.', 'From here on b′ is the shorter side of the effective area.'));
  }
  if (ctx.explain) {
    body += why(tx('Warum eine reduzierte Fläche?', 'Why an effective area?'), [
      tx('Die Tragfähigkeitsformel kennt nur eine mittige Last. Man ersetzt die Sohle darum durch die grösste Fläche, deren Schwerpunkt im Angriffspunkt der Last liegt – je Richtung um 2e kleiner. Fläche und Widerstand werden so kleiner; das liegt auf der sicheren Seite.',
        'The bearing capacity formula only knows a concentric load. The base is therefore replaced by the largest area whose centroid lies at the point where the load acts – smaller by 2e in each direction. Area and resistance become smaller; this is on the safe side.'),
    ]);
  }
  addStep(ctx, L('Reduzierte Fläche', 'Effective area'), body);
}

// ---------- Tragfähigkeitsbeiwerte ----------

function nStep(ctx, ft) {
  const f = ctx.f;
  const N = ft.N;
  const phiD = ft.soil.phiD;
  let body = note(tx('Die Tragfähigkeitsbeiwerte hängen nur vom Reibungswinkel ab. Eingesetzt wird der Bemessungswert φ_d.', 'The bearing capacity factors only depend on the friction angle. The design value φ_d is used.'));
  if (phiD > EPS) {
    const phi = f.angle(phiD);
    const p = num(phi);
    const Nq = f.coef(N.Nq);
    body += res(line('N_q', 'e^{\\pi \\cdot \\tan\\varphi_d} \\cdot \\tan^2\\left(45^\\circ + \\dfrac{\\varphi_d}{2}\\right)',
      `e^{\\pi \\cdot \\tan ${phi}^\\circ} \\cdot \\tan^2\\left(45^\\circ + \\dfrac{${phi}^\\circ}{2}\\right)`, Nq, '', Math.exp(Math.PI * tanD(p)) * tanD(45 + p / 2) ** 2));
    body += res(line('N_c', '(N_q - 1) \\cdot \\cot\\varphi_d', `(${Nq} - 1) \\cdot \\cot ${phi}^\\circ`, f.coef(N.Nc), '', (num(Nq) - 1) / tanD(p)));
    body += res(line('N_\\gamma', '1.8 \\cdot (N_q - 1) \\cdot \\tan\\varphi_d', `1.8 \\cdot (${Nq} - 1) \\cdot \\tan ${phi}^\\circ`, f.coef(N.Ng), '', 1.8 * (num(Nq) - 1) * tanD(p)));
    body += given(tx('N_q und N_c nach Prandtl und Reissner, N_γ nach Brinch Hansen.', 'N_q and N_c according to Prandtl and Reissner, N_γ according to Brinch Hansen.'));
  } else {
    body += given(ft.soil.sigmaT > EPS
      ? tx('φ_d = 0 (undrainiert): Reibung trägt nichts. Es zählen die Kohäsion und die Überlagerung neben dem Fundament (N_q = 1).', 'φ_d = 0 (undrained): friction carries nothing. The cohesion and the overburden beside the footing (N_q = 1) count.')
      : tx('φ_d = 0 (undrainiert): Reibung trägt nichts, es zählt nur die Kohäsion.', 'φ_d = 0 (undrained): friction carries nothing, only the cohesion counts.'));
    body += res(line('N_c', '\\pi + 2', '', f.coef(N.Nc), '', Math.PI + 2));
    body += res(`N_q = ${underlined('1')},\\qquad N_\\gamma = ${underlined('0')}`);
  }
  if (ctx.explain) {
    body += why(tx('Woher kommen N_q, N_c und N_γ?', 'Where do N_q, N_c and N_γ come from?'), [
      tx('N_q und N_c folgen aus dem Bruchkörper nach Prandtl: ein Keil unter der Sohle, eine logarithmische Spirale und ein Keil daneben, der bis zur Oberfläche reicht. Für N_γ gibt es keine geschlossene Lösung; hier gilt die Näherung von Brinch Hansen.',
        'N_q and N_c follow from the failure mechanism by Prandtl: a wedge below the base, a logarithmic spiral and a wedge beside it reaching up to the surface. There is no closed solution for N_γ; the approximation by Brinch Hansen is used here.'),
      tx('Alle drei wachsen sehr stark mit φ: Wenige Grad mehr Reibung geben ein Vielfaches an Tragfähigkeit. Darum zählt der Bemessungswert φ_d so viel.',
        'All three grow very strongly with φ: a few degrees more friction give several times the bearing capacity. That is why the design value φ_d matters so much.'),
    ]);
  }
  addStep(ctx, L('Beiwerte aus dem Reibungswinkel', 'Factors from the friction angle'), body);
}

// ---------- Korrekturfaktoren ----------

function shapeDepthStep(ctx, ft) {
  const f = ctx.f;
  const F = ft.factors;
  const dm = ft.dims;
  const phiD = ft.soil.phiD;
  const ones = [];
  let body = note(tx(
    'Korrekturfaktoren passen die Grundformel (Streifen, Sohle an der Oberfläche, lotrechte Last, waagrechtes Gelände) an den wirklichen Fall an – je einer für das Kohäsions-, das Tiefen- und das Breitenglied (Index c, q, γ). Gerechnet wird mit φ_d und der reduzierten Fläche.',
    'Correction factors adapt the basic formula (strip, base at the surface, vertical load, level ground) to the actual case – one each for the cohesion, the depth and the width term (index c, q, γ). They are calculated with φ_d and the effective area.',
  ));
  if (ft.strip) {
    ones.push(['s_c, s_q, s_γ (Streifen)', 's_c, s_q, s_γ (strip)']);
  } else {
    body += sub(tx('Form', 'Shape'));
    const bS = f.len(dm.bForm);
    const lS = f.len(dm.lForm);
    const Nq = f.coef(ft.N.Nq);
    const Nc = f.coef(ft.N.Nc);
    body += res(line('s_c = s_q', "1 + \\dfrac{b'}{l'} \\cdot \\dfrac{N_q}{N_c}", `1 + \\dfrac{${bS}}{${lS}} \\cdot \\dfrac{${Nq}}{${Nc}}`, f.fac(F.s.c), '', 1 + (num(bS) / num(lS)) * (num(Nq) / num(Nc))));
    body += res(line('s_\\gamma', "1 - 0.4 \\cdot \\dfrac{b'}{l'}", `1 - 0.4 \\cdot \\dfrac{${bS}}{${lS}}`, f.fac(F.s.g), '', 1 - (0.4 * num(bS)) / num(lS)));
  }
  body += sub(tx('Tiefe', 'Depth'));
  if (dm.t > EPS) {
    const k = f.fac(F.d.k);
    const t = f.input(dm.t);
    const b = f.input(dm.b);
    body += eq(line('\\arctan\\dfrac{t}{b}', '', `\\arctan\\dfrac{${t}}{${b}}`, k, 'rad', Math.atan(num(t) / num(b)), false));
    body += note(tx('arctan(t/b) im Bogenmass, mit der ganzen Breite b – auch wenn t kleiner als b ist.', 'arctan(t/b) in radians, with the full width b – also when t is smaller than b.'));
    body += res(line('d_c', '1 + 0.4 \\cdot \\arctan\\dfrac{t}{b}', `1 + 0.4 \\cdot ${k}`, f.fac(F.d.c), '', 1 + 0.4 * num(k)));
    if (phiD > EPS) {
      const phi = f.angle(phiD);
      // Beiwert vor arctan(t/b) zuerst für sich: die Zahlenzeile von d_q bleibt so auch auf dem Telefon einzeilig
      const kq = 2 * tanD(phi) * (1 - sinD(phi)) ** 2;
      const kqS = f.fac(kq);
      body += eq(line('2 \\tan\\varphi_d \\cdot (1 - \\sin\\varphi_d)^2', '', `2 \\tan ${phi}^\\circ \\cdot (1 - \\sin ${phi}^\\circ)^2`, kqS, '', kq, false));
      body += res(line('d_q', '1 + 2 \\tan\\varphi_d \\cdot (1 - \\sin\\varphi_d)^2 \\cdot \\arctan\\dfrac{t}{b}', `1 + ${kqS} \\cdot ${k}`, f.fac(F.d.q), '', 1 + num(kqS) * num(k)));
    } else {
      ones.push(['d_q (φ_d = 0)', 'd_q (φ_d = 0)']);
    }
    ones.push(['d_γ', 'd_γ']);
  } else {
    body += given(tx('t = 0: Die Sohle liegt an der Oberfläche.', 't = 0: the base lies at the surface.'));
    ones.push(['d_c, d_q, d_γ (t = 0)', 'd_c, d_q, d_γ (t = 0)']);
  }
  body += onesLine(ones);
  const source = [];
  if (!ft.strip) source.push(['Formfaktoren nach De Beer und Vesić, vereinfacht mit s_q = s_c', 'Shape factors according to De Beer and Vesić, simplified with s_q = s_c']);
  if (dm.t > EPS) source.push(['Tiefenfaktoren nach Brinch Hansen, auch für t ≤ b mit arctan (t/b)', 'Depth factors according to Brinch Hansen, with arctan (t/b) also for t ≤ b']);
  if (source.length) body += given(tx(`${source.map((x) => x[0]).join('. ')}.`, `${source.map((x) => x[1]).join('. ')}.`));
  if (ctx.explain) {
    body += why(tx('Warum Form- und Tiefenfaktoren?', 'Why shape and depth factors?'), [
      tx('Die Grundformel gilt für einen unendlich langen Streifen an der Oberfläche. Unter einem Rechteck kann der Boden auch zu den Stirnseiten ausweichen: Das Kohäsions- und das Tiefenglied wachsen (s_c, s_q > 1), das Breitenglied nimmt ab (s_γ < 1).',
        'The basic formula applies to an infinitely long strip at the surface. Below a rectangle the soil can also escape towards the ends: the cohesion and depth terms grow (s_c, s_q > 1), the width term decreases (s_γ < 1).'),
      tx('Liegt die Sohle tiefer, muss der Bruchkörper zusätzlich den Boden über der Sohle abscheren. σ′_t erfasst dessen Gewicht, nicht aber seine Festigkeit – das tun die Tiefenfaktoren d_c und d_q.',
        'If the base lies deeper, the failure mechanism must also shear through the soil above the base. σ′_t captures its weight, but not its strength – the depth factors d_c and d_q do that.'),
    ]);
  }
  addStep(ctx, L('Form und Tiefe', 'Shape and depth'), body);
}

// Geneigte Sohle: Die i-Faktoren nehmen H_d und V_d waagrecht und lotrecht, bis eine Quelle für die Kräfte längs und
// quer zur Sohle da ist (Entscheid 26.12.2026). Quer zur Sohle gemessen ist die Last um |δ_R − α| geneigt: Ist das mehr
// als δ_R (δ_R < α/2), kann R_N,d zu gross sein, sonst eher zu klein. [de, en]
export function tiltNote(deltaR, alpha, drained) {
  const own = Number(Math.abs(deltaR - alpha).toFixed(6));
  const [d, e] = [plainNum(deltaR), plainNum(own)];
  const side = Math.abs(own - deltaR) < 1e-6
    ? [`um |δ_R − α| = ${e}° geneigt, gleich viel wie δ_R: Hier ändert das nichts.`, `inclined by |δ_R − α| = ${e}°, the same as δ_R: this makes no difference here.`]
    : own > deltaR
      ? [`um |δ_R − α| = ${e}° geneigt statt um δ_R = ${d}°: R_N,d kann darum zu gross sein (unsichere Seite).`, `inclined by |δ_R − α| = ${e}° instead of δ_R = ${d}°: R_N,d may therefore be too large (unsafe side).`]
      : [`um |δ_R − α| = ${e}° geneigt statt um δ_R = ${d}°: R_N,d kann darum zu klein sein (sichere Seite).`, `inclined by |δ_R − α| = ${e}° instead of δ_R = ${d}°: R_N,d may therefore be too small (safe side).`];
  const base = drained
    ? ['Vereinfacht, lotrecht gemessen: Die i-Faktoren rechnen mit V_d lotrecht und H_d waagrecht, nicht quer und längs zur geneigten Sohle.', 'Simplified, measured vertically: the i factors use V_d vertical and H_d horizontal, not normal and parallel to the inclined base.']
    : ['Vereinfacht, lotrecht gemessen: Der Faktor i_c rechnet mit H_d waagrecht, nicht mit der Kraft längs der geneigten Sohle.', 'Simplified, measured vertically: the factor i_c uses H_d horizontal, not the force parallel to the inclined base.'];
  return [`${base[0]} Quer zur Sohle gemessen ist die Last ${side[0]}`, `${base[1]} Measured normal to the base, the load is ${side[1]}`];
}

function inclinationStep(ctx, ft, inp) {
  const f = ctx.f;
  const F = ft.factors;
  const ld = ft.loads;
  const phiD = ft.soil.phiD;
  const phi = f.angle(phiD);
  const ones = [];
  let body = note(tx('Eine schräge Last, ein geneigtes Gelände und eine geneigte Sohle mindern die Tragfähigkeit.', 'An inclined load, sloping ground and an inclined base reduce the bearing capacity.'));
  // Lastneigung (Brinch Hansen): m = H_d/(V_d + A′·c_d·cot φ_d), ohne Kohäsion m = tan δ_R; φ_d = 0: u = H_d/(A′·c_d)
  if (ld.deltaR > 0) {
    body += sub(tx('Lastneigung', 'Load inclination'));
    const dR = plainNum(ld.deltaR);
    const needsH = ld.adhesion > 0 || !(phiD > EPS);
    let V = '';
    let H = '';
    if (needsH) {
      if (ld.Vk > 0) {
        V = f.force(ld.Vd);
        H = f.force(ld.Hd);
      } else {
        // ohne Last gelten die Faktoren bei der Höchstlast (Rechenkern: loads.at)
        V = f.force(ld.at);
        H = f.force(ld.at * tanD(ld.deltaR));
        body += given(tx(`Ohne Last gelten die Faktoren bei der Höchstlast V_d = E_d,max = ${V} ${ctx.fU} (siehe Widerstand und Höchstlast).`, `Without load the factors apply at the maximum load V_d = E_d,max = ${V} ${ctx.fU} (see resistance and maximum load).`));
        body += eq(line('H_d', 'V_d \\cdot \\tan\\delta_R', `${V} \\cdot \\tan ${dR}^\\circ`, H, ctx.fU, num(V) * tanD(dR), false));
      }
    }
    const A = f.len(ft.dims.AEff);
    const cD = f.force(ft.soil.cD);
    if (phiD > EPS) {
      let mS = f.incl(F.i.m);
      if (ld.adhesion > 0) {
        body += given(tx(
          'Mit Kohäsion zählt nach Brinch Hansen neben V_d auch der Anteil der Kohäsion A′ · c_d · cot φ_d; ohne Kohäsion wäre m = tan δ_R. Die i-Faktoren hängen so vom Betrag der Last ab und gelten für V_d.',
          'With cohesion, Brinch Hansen counts the cohesion share A′ · c_d · cot φ_d in addition to V_d; without cohesion m = tan δ_R. The i factors thus depend on the magnitude of the load and apply to V_d.',
        ));
        const adh = f.force(ld.adhesion);
        body += eq(line("A' \\cdot c_d \\cdot \\cot\\varphi_d", '', `${A} \\cdot ${cD} \\cdot \\cot ${phi}^\\circ`, adh, ctx.fU, (num(A) * num(cD)) / tanD(phi), false));
        body += res(line('m', "\\dfrac{H_d}{V_d + A' \\cdot c_d \\cdot \\cot\\varphi_d}", `\\dfrac{${H}}{${V} + ${adh}}`, mS, '', num(H) / (num(V) + num(adh))));
      } else {
        body += res(line('m', '\\dfrac{H_d}{V_d} = \\tan\\delta_R', `\\tan ${dR}^\\circ`, mS, '', tanD(dR)));
        body += note(tx('Ohne Kohäsion ist das Neigungsmass m einfach das Verhältnis H/V = tan δ_R.', 'Without cohesion the inclination measure m is simply the ratio H/V = tan δ_R.'));
      }
      mS = num(mS);
      const iq = f.fac(F.i.q);
      body += res(line('i_q', '(1 - 0.5 \\cdot m)^5', `(1 - 0.5 \\cdot ${f.incl(F.i.m)})^5`, iq, '', (1 - 0.5 * mS) ** 5));
      if (inp.alpha > 0) {
        const a = plainNum(inp.alpha);
        body += res(line('i_\\gamma', '\\left(1 - \\left(0.7 - \\dfrac{\\alpha}{450^\\circ}\\right) \\cdot m\\right)^5',
          `\\left(1 - \\left(0.7 - \\dfrac{${a}^\\circ}{450^\\circ}\\right) \\cdot ${f.incl(F.i.m)}\\right)^5`, f.fac(F.i.g), '', (1 - (0.7 - num(a) / 450) * mS) ** 5));
      } else {
        body += res(line('i_\\gamma', '(1 - 0.7 \\cdot m)^5', `(1 - 0.7 \\cdot ${f.incl(F.i.m)})^5`, f.fac(F.i.g), '', (1 - 0.7 * mS) ** 5));
        body += note(tx('Bei geneigter Sohle stünde statt 0.7 der Wert 0.7 − α/450°.', 'With an inclined base, 0.7 − α/450° would replace 0.7.'));
      }
      const Nq = f.coef(ft.N.Nq);
      const formula = 'i_q - \\dfrac{1 - i_q}{N_q - 1}';
      const numbers = `${iq} - \\dfrac{1 - ${iq}}{${Nq} - 1}`;
      const calc = num(iq) - (1 - num(iq)) / (num(Nq) - 1);
      if (!F.icClipped) {
        body += res(line('i_c', formula, numbers, f.fac(F.i.c), '', calc));
      } else {
        const raw = finite(F.icRaw) ? F.icRaw : calc;
        body += eq(`${line('i_c', formula, numbers, f.fac(raw), '', calc, false)} < 0`);
        body += res(`i_c = ${underlined('0')}`);
        body += warnHtml(ctx, ['ftIcClipped']);
      }
    } else {
      // undrainiert: i_q = i_γ = 1, i_c = 0.5 + 0.5·√(1 − u)
      body += given(tx('φ_d = 0 (undrainiert): Für i_c zählt nach DIN 4017 und Eurocode 7 das Verhältnis u der waagrechten Last zur Haftung A′ · c_d in der Sohle.', 'φ_d = 0 (undrained): according to DIN 4017 and Eurocode 7, the ratio u of the horizontal load to the adhesion A′ · c_d in the base counts for i_c.'));
      const uS = f.incl(F.u);
      body += eq(line('u', "\\dfrac{H_d}{A' \\cdot c_d}", `\\dfrac{${H}}{${A} \\cdot ${cD}}`, uS, '', num(H) / (num(A) * num(cD)), false));
      if (!F.slides) {
        body += res(line('i_c', '0.5 + 0.5 \\cdot \\sqrt{1 - u}', `0.5 + 0.5 \\cdot \\sqrt{1 - ${uS}}`, f.fac(F.i.c), '', 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - num(uS)))));
      } else {
        body += eq(`u = ${uS} > 1`);
        body += given(tx('Die Formel i_c = 0.5 + 0.5 · √(1 − u) gilt nur bis u = 1.', 'The formula i_c = 0.5 + 0.5 · √(1 − u) only applies up to u = 1.'));
        body += res(`i_c = ${underlined('0')}`);
        body += warnHtml(ctx, ['ftUndrainedSliding']);
      }
      ones.push(['i_q, i_γ (φ_d = 0)', 'i_q, i_γ (φ_d = 0)']);
    }
  } else {
    ones.push(['i_c, i_q, i_γ (Last lotrecht, δ_R = 0)', 'i_c, i_q, i_γ (vertical load, δ_R = 0)']);
  }
  // Gleiten: kein eigener Nachweis (Kap. 6), aber die Meldung, wenn H_d grösser ist als der Widerstand in der Sohle
  body += warnHtml(ctx, ['ftSliding']);
  if (ld.deltaR > 0) {
    if (ft.sliding && ft.sliding.ok) body += note(tx('Gleiten unter H_d ist hier nicht nachgewiesen.', 'Sliding under H_d is not checked here.'));
  }
  // Geländeneigung
  if (inp.beta > 0) {
    body += sub(tx('Geländeneigung', 'Ground inclination'));
    const be = plainNum(inp.beta);
    body += res(line('g_c', '1 - \\dfrac{\\beta}{147^\\circ}', `1 - \\dfrac{${be}^\\circ}{147^\\circ}`, f.fac(F.g.c), '', 1 - num(be) / 147));
    body += res(line('g_q = g_\\gamma', '(1 - 0.5 \\cdot \\tan\\beta)^5', `(1 - 0.5 \\cdot \\tan ${be}^\\circ)^5`, f.fac(F.g.q), '', (1 - 0.5 * tanD(be)) ** 5));
    body += warnHtml(ctx, ['ftSlopeSteep', 'ftSlopeCheck']);
  } else {
    ones.push(['g_c, g_q, g_γ (Gelände waagrecht, β = 0)', 'g_c, g_q, g_γ (level ground, β = 0)']);
  }
  // Sohlneigung (die Faktoren heissen auch b′_c, b′_q, b′_γ – einmal genannt)
  if (inp.alpha > 0) {
    body += sub(tx('Sohlneigung', 'Base inclination'));
    const a = plainNum(inp.alpha);
    const aRad = f.fac(inp.alpha * RAD);
    body += given(tx(
      `α = ${a}° = ${aRad} im Bogenmass; Sohlneigungsfaktoren b_c, b_q, b_γ (auch b′_c, b′_q, b′_γ geschrieben).`,
      `α = ${a}° = ${aRad} in radians; base inclination factors b_c, b_q, b_γ (also written b′_c, b′_q, b′_γ).`,
    ));
    body += res(line('b_c', '1 - \\dfrac{\\alpha}{147^\\circ}', `1 - \\dfrac{${a}^\\circ}{147^\\circ}`, f.fac(F.b.c), '', 1 - num(a) / 147));
    if (phiD > EPS) {
      body += res(line('b_q', 'e^{-2 \\cdot \\alpha \\cdot \\tan\\varphi_d}', `e^{-2 \\cdot ${aRad} \\cdot \\tan ${phi}^\\circ}`, f.fac(F.b.q), '', Math.exp(-2 * num(aRad) * tanD(phi))));
      body += res(line('b_\\gamma', 'e^{-2.7 \\cdot \\alpha \\cdot \\tan\\varphi_d}', `e^{-2.7 \\cdot ${aRad} \\cdot \\tan ${phi}^\\circ}`, f.fac(F.b.g), '', Math.exp(-2.7 * num(aRad) * tanD(phi))));
    } else {
      ones.push(['b_q, b_γ (φ_d = 0)', 'b_q, b_γ (φ_d = 0)']);
    }
    body += given(tx(...tiltNote(ld.deltaR, inp.alpha, phiD > EPS)));
  } else {
    ones.push(['b_c, b_q, b_γ (Sohle waagrecht, α = 0; Sohlneigungsfaktoren, auch b′_c, b′_q, b′_γ geschrieben)', 'b_c, b_q, b_γ (level base, α = 0; base inclination factors, also written b′_c, b′_q, b′_γ)']);
  }
  body += onesLine(ones);
  const hansen = [ld.deltaR > 0 && phiD > EPS ? 'i' : '', inp.beta > 0 ? 'g' : '', inp.alpha > 0 ? 'b' : ''].filter(Boolean);
  if (hansen.length) body += given(tx(`Faktoren ${hansen.join(', ')} nach Brinch Hansen (1970).`, `Factors ${hansen.join(', ')} according to Brinch Hansen (1970).`));
  // ohne Neigung hat der Schritt keine Rechnung: In der Übersicht stand dann nur der Titel
  if (!body.includes('class="sol-res')) body += `<div class="sol-res gb-res-text">${escapeHtml(L('keine Neigung: alle Faktoren = 1', 'no inclination: all factors = 1'))}</div>`;
  body += sub(tx('Zusammenstellung', 'Summary'));
  body += factorTable(ctx, ft);
  if (ctx.explain) {
    body += why(tx('Warum mindern Neigungen?', 'Why do inclinations reduce the capacity?'), [
      tx('Eine waagrechte Komponente der Last schiebt den Bruchkörper zur Seite: Er wird flacher und kleiner, der Boden weicht leichter aus. Ein geneigtes Gelände nimmt dem Bruchkörper auf der tieferen Seite Gewicht weg; eine geneigte Sohle verkürzt seinen Weg.',
        'A horizontal component of the load pushes the failure mechanism sideways: it becomes flatter and smaller, the soil escapes more easily. Sloping ground removes weight from the mechanism on the lower side; an inclined base shortens its path.'),
    ]);
  }
  addStep(ctx, L('Neigungen', 'Inclinations'), body);
}

// Zusammenstellung der Faktoren: Zeilen s, d, i, g, b, Spalten c, q, γ, Fuss Π = s · d · i · g · b
function factorTable(ctx, ft) {
  const f = ctx.f;
  const F = ft.factors;
  const P = ft.terms.prod;
  const val = (v) => (isOne(v) ? '1' : htmlNum(f.fac(v)));
  const names = [
    ['s', L('Form', 'shape')], ['d', L('Tiefe', 'depth')], ['i', L('Lastneigung', 'load inclination')],
    ['g', L('Gelände', 'ground')], ['b', L('Sohle', 'base')],
  ];
  const rows = names.map(([key, what]) => `<tr>${td(`${key} <span class="gb-muted">${escapeHtml(what)}</span>`, false)}${td(val(F[key].c))}${td(val(F[key].q))}${td(val(F[key].g))}</tr>`);
  const foot = `<tr class="sum">${td('Π', false)}${td(htmlNum(f.fac(P.c)))}${td(htmlNum(f.fac(P.q)))}${td(htmlNum(f.fac(P.g)))}</tr>`;
  return tableHtml('gb-sol-foot-factors', [th('', false), th('c'), th('q'), th('γ')], rows, foot)
    + unitsLine(tx('Π = s · d · i · g · b: Produkt je Glied der Formel (Spalte), gerechnet mit den ungerundeten Faktoren.', 'Π = s · d · i · g · b: product for each term of the formula (column), calculated with the unrounded factors.'));
}

// ---------- Bruchspannung ----------

// γ₂ als Text (wie im Glied N_γ)
const gamma2Text = (ctx, ft) => ctx.f.force(ft.soil.gamma2);

function overburdenStep(ctx, ft, inp) {
  const f = ctx.f;
  const so = ft.soil;
  const dm = ft.dims;
  const gG = inp.gammaGamma;
  const gGt = factorText(gG);
  const gw = plainNum(GAMMA_W);
  let body = note(tx(
    'σ′_t ist die wirksame Spannung im Boden neben dem Fundament auf der Höhe der Sohle (mit der Auflast q). Sie drückt auf den seitlichen Teil des Bruchkörpers. Unter dem Grundwasserspiegel zählt die Wichte unter Auftrieb γ − γ_w.',
    'σ′_t is the effective stress in the soil next to the footing at the level of the base (with the surcharge q). It presses on the lateral part of the failure mechanism. Below the groundwater level the buoyant unit weight γ − γ_w counts.',
  ));
  const parts = Array.isArray(so.overburden) ? so.overburden : [];
  const terms = [];
  let calc = 0;
  for (const part of parts) {
    const h = f.input(part.h);
    let g = part.wet ? `(${plainNum(part.gamma)} - ${gw})` : plainNum(part.gamma);
    let gv = part.wet ? part.gamma - GAMMA_W : part.gamma;
    if (!isOne(gG)) {
      g = `\\dfrac{${g}}{${gGt}}`;
      gv /= num(gGt);
    }
    terms.push(`${g} \\cdot ${h}`);
    calc += gv * num(h);
  }
  const hasQ = so.q > 0;
  if (hasQ) {
    terms.push(plainNum(so.q));
    calc += num(plainNum(so.q));
  }
  if (!parts.length) body += given(tx('t = 0: Über der Sohle liegt kein Boden.', 't = 0: there is no soil above the base.'));
  const sT = f.force(so.sigmaT);
  if (terms.length) {
    let formula = 'q';
    if (parts.length) formula = `\\sum ${isOne(gG) ? '\\gamma_i' : '\\dfrac{\\gamma_i}{\\gamma_\\gamma}'} \\cdot h_i${hasQ ? ' + q' : ''}`;
    body += res(line("\\sigma'_t", formula, terms.join(' + '), sT, 'kN/m^2', calc));
    if (parts.length && hasQ && !isOne(gG)) body += given(tx('Die Wichten werden durch γ_γ geteilt, die Auflast q nicht.', 'The unit weights are divided by γ_γ, the surcharge q is not.'));
    if (parts.length > 1 || parts.some((p) => p.wet)) {
      const de = parts.map((p) => `Schicht ${p.nr}${p.wet ? ' unter dem GWS' : ''}: h = ${f.input(p.h)} m`).join('; ');
      const en = parts.map((p) => `layer ${p.nr}${p.wet ? ' below the GWL' : ''}: h = ${f.input(p.h)} m`).join('; ');
      body += given(tx(`Teile über der Sohle: ${de}.`, `Parts above the base: ${en}.`));
    }
  } else {
    body += res(`\\sigma'_t = ${underlined(`0${unit('kN/m^2')}`)}`);
  }
  body += warnHtml(ctx, ['ftWaterAboveBase']);
  // Wichte im Bruchkörper
  body += sub(tx('Wichte im Bruchkörper γ₂', 'Unit weight in the failure zone γ₂'));
  const g2 = gamma2Text(ctx, ft);
  const bF = f.len(dm.bForm);
  if (so.water === 'below') {
    body += given(tx('Der GWS liegt auf oder über der Sohle: Im Bruchkörper zählt die Wichte unter Auftrieb.', 'The GWL lies at or above the base: the buoyant unit weight counts in the failure zone.'));
    body += res(isOne(gG)
      ? line("\\gamma_2 = \\gamma'", '\\gamma - \\gamma_w', `${plainNum(so.gamma)} - ${gw}`, g2, 'kN/m^3', so.gamma - GAMMA_W)
      : line('\\gamma_2', '\\dfrac{\\gamma - \\gamma_w}{\\gamma_\\gamma}', `\\dfrac{${plainNum(so.gamma)} - ${gw}}{${gGt}}`, g2, 'kN/m^3', (so.gamma - GAMMA_W) / num(gGt)));
  } else if (so.water === 'within') {
    const zw = f.input(inp.gws);
    const t = f.input(dm.t);
    const deep = f.len(dm.t + dm.bForm);
    body += given(tx(
      `Der GWS (z_GWS = ${zw} m) liegt zwischen der Sohle und der Tiefe t + b′ = ${deep} m: γ₂ wird zwischen γ′ (GWS an der Sohle) und γ (GWS ab t + b′) linear interpoliert.`,
      `The GWL (z_GWL = ${zw} m) lies between the base and the depth t + b′ = ${deep} m: γ₂ is interpolated linearly between γ′ (GWL at the base) and γ (GWL from t + b′).`,
    ));
    if (isOne(gG)) {
      const gp = plainNum(so.gamma - GAMMA_W);
      body += eq(line("\\gamma'", '\\gamma - \\gamma_w', `${plainNum(so.gamma)} - ${gw}`, gp, 'kN/m^3', so.gamma - GAMMA_W, false));
      body += res(line('\\gamma_2', `\\gamma' + \\dfrac{${zGws()} - t}{b'} \\cdot \\gamma_w`, `${gp} + \\dfrac{${zw} - ${t}}{${bF}} \\cdot ${gw}`, g2, 'kN/m^3', num(gp) + ((num(zw) - num(t)) / num(bF)) * GAMMA_W));
    } else {
      const gpd = f.force((so.gamma - GAMMA_W) / gG);
      const gdd = f.force(so.gammaD);
      body += eq(line("\\gamma'_d", '\\dfrac{\\gamma - \\gamma_w}{\\gamma_\\gamma}', `\\dfrac{${plainNum(so.gamma)} - ${gw}}{${gGt}}`, gpd, 'kN/m^3', (so.gamma - GAMMA_W) / num(gGt), false));
      body += res(line('\\gamma_2', `\\gamma'_d + \\dfrac{${zGws()} - t}{b'} \\cdot (\\gamma_d - \\gamma'_d)`, `${gpd} + \\dfrac{${zw} - ${t}}{${bF}} \\cdot (${gdd} - ${gpd})`, g2, 'kN/m^3', num(gpd) + ((num(zw) - num(t)) / num(bF)) * (num(gdd) - num(gpd))));
    }
  } else {
    body += given(inp.gws === null
      ? tx('Kein Grundwasser: γ₂ = γ_d.', 'No groundwater: γ₂ = γ_d.')
      : tx(`Der GWS liegt tiefer als t + b′ = ${f.len(dm.t + dm.bForm)} m: γ₂ = γ_d.`, `The GWL lies deeper than t + b′ = ${f.len(dm.t + dm.bForm)} m: γ₂ = γ_d.`));
    body += res(line('\\gamma_2 = \\gamma_d', '\\dfrac{\\gamma}{\\gamma_\\gamma}', `\\dfrac{${plainNum(so.gamma)}}{${gGt}}`, g2, 'kN/m^3', so.gamma / num(gGt)));
  }
  body += note(tx('γ₂ ist die Wichte der Schicht an der Sohle, im Grundwasser γ′. Liegt der GWS weniger als b′ unter der Sohle, gilt ein Wert dazwischen.', 'γ₂ is the unit weight of the layer at the base, γ′ below the groundwater. If the GWL lies less than b′ below the base, a value in between applies.'));
  body += warnHtml(ctx, ['ftSurchargeHolding']);
  if (ctx.explain) {
    body += why(tx('Warum zählt der Boden neben dem Fundament?', 'Why does the soil next to the footing count?'), [
      tx('Beim Grundbruch wird der Boden neben dem Fundament angehoben. Sein Gewicht hält dagegen – je tiefer die Sohle, desto mehr. Es zählt die wirksame Spannung: Unter dem Grundwasser drückt der Boden nur mit γ − γ_w.',
        'In a bearing capacity failure the soil next to the footing is lifted. Its weight resists – the deeper the base, the more. The effective stress counts: below the groundwater the soil only presses with γ − γ_w.'),
    ]);
  }
  addStep(ctx, L('Überlagerung und Wichte', 'Overburden and unit weight'), body);
}

function termsStep(ctx, ft) {
  const f = ctx.f;
  const so = ft.soil;
  const N = ft.N;
  const T = ft.terms;
  const P = T.prod;
  let body = note(tx(
    'Die Bruchspannung σ_f ist die mittlere Spannung unter der reduzierten Fläche, bei der der Boden seitlich ausweicht (Grundbruch). Sie setzt sich aus drei Gliedern zusammen: Kohäsion, Überlagerung und Eigengewicht des Bruchkörpers.',
    'The ultimate bearing pressure σ_f is the mean stress below the effective area at which the soil escapes sideways (bearing capacity failure). It consists of three terms: cohesion, overburden and self-weight of the failure mechanism.',
  ));
  body += eq("\\sigma_f = c_d \\cdot N_c \\cdot \\Pi_c + \\sigma'_t \\cdot N_q \\cdot \\Pi_q + \\tfrac{1}{2} \\cdot b' \\cdot \\gamma_2 \\cdot N_\\gamma \\cdot \\Pi_\\gamma");
  body += given(tx('Π = s · d · i · g · b je Glied aus der Zusammenstellung der Korrekturfaktoren.', 'Π = s · d · i · g · b for each term from the summary of the correction factors.'));
  const Nc = f.coef(N.Nc);
  const Nq = f.coef(N.Nq);
  const Ng = f.coef(N.Ng);
  const shown = [];
  const names = [];
  // Kohäsionsglied
  if (!(so.cD > 0)) {
    body += eq('\\sigma_{f,c} = 0');
    body += note(tx('c_d = 0: kein Kohäsionsglied.', 'c_d = 0: no cohesion term.'));
  } else if (!(P.c > 0)) {
    body += eq('\\sigma_{f,c} = c_d \\cdot N_c \\cdot \\Pi_c = 0');
    body += note(tx('i_c = 0: Das Kohäsionsglied entfällt.', 'i_c = 0: the cohesion term drops out.'));
  } else {
    const cD = f.force(so.cD);
    const Pc = f.fac(P.c);
    const tc = f.force(T.c);
    body += eq(line('\\sigma_{f,c}', 'c_d \\cdot N_c \\cdot \\Pi_c', `${cD} \\cdot ${Nc} \\cdot ${Pc}`, tc, 'kN/m^2', num(cD) * num(Nc) * num(Pc), false));
    shown.push(tc);
    names.push('\\sigma_{f,c}');
  }
  // Tiefenglied
  if (!(so.sigmaT > 0)) {
    body += eq('\\sigma_{f,q} = 0');
    body += note(tx("σ′_t = 0: kein Tiefenglied.", "σ′_t = 0: no depth term."));
  } else {
    const sT = f.force(so.sigmaT);
    const Pq = f.fac(P.q);
    const tq = f.force(T.q);
    body += eq(line('\\sigma_{f,q}', "\\sigma'_t \\cdot N_q \\cdot \\Pi_q", `${sT} \\cdot ${Nq} \\cdot ${Pq}`, tq, 'kN/m^2', num(sT) * num(Nq) * num(Pq), false));
    shown.push(tq);
    names.push('\\sigma_{f,q}');
  }
  // Breitenglied
  if (!(N.Ng > 0) || !(P.g > 0)) {
    body += eq('\\sigma_{f,\\gamma} = 0');
    body += note(N.Ng > 0
      ? tx('Π_γ = 0: kein Breitenglied.', 'Π_γ = 0: no width term.')
      : tx('φ_d = 0: N_γ = 0, das Breitenglied entfällt.', 'φ_d = 0: N_γ = 0, the width term drops out.'));
  } else {
    const bF = f.len(ft.dims.bForm);
    const g2 = gamma2Text(ctx, ft);
    const Pg = f.fac(P.g);
    const tg = f.force(T.g);
    body += eq(line('\\sigma_{f,\\gamma}', "\\tfrac{1}{2} \\cdot b' \\cdot \\gamma_2 \\cdot N_\\gamma \\cdot \\Pi_\\gamma", `0.5 \\cdot ${bF} \\cdot ${g2} \\cdot ${Ng} \\cdot ${Pg}`, tg, 'kN/m^2', 0.5 * num(bF) * num(g2) * num(Ng) * num(Pg), false));
    shown.push(tg);
    names.push('\\sigma_{f,\\gamma}');
  }
  const sigmaF = f.force(ft.sigmaF);
  if (shown.length > 1) {
    const sum = sumOf(shown);
    body += res(line('\\sigma_f', names.join(' + '), sum.tex, sigmaF, 'kN/m^2', sum.calc));
  } else if (shown.length === 1) {
    body += res(`\\sigma_f = ${names[0]} = ${underlined(`${sigmaF}${unit('kN/m^2')}`)}`);
  } else {
    body += res(`\\sigma_f = ${underlined(`${sigmaF}${unit('kN/m^2')}`)}`);
  }
  if (so.zone && finite(so.zone.depth)) {
    body += note(tx(`Der Bruchkörper nach Prandtl reicht mit b′ und φ_d bis rund ${fixed(so.zone.depth, ctx.mid)} m unter die Sohle (nur zur Orientierung, geht nicht in σ_f ein).`, `With b′ and φ_d the failure mechanism according to Prandtl reaches about ${fixed(so.zone.depth, ctx.mid)} m below the base (for orientation only, it does not enter σ_f).`));
  }
  body += warnHtml(ctx, ['ftLayerInZone']);
  if (ctx.explain) {
    body += why(tx('Was bedeuten die drei Glieder?', 'What do the three terms mean?'), [
      tx('Kohäsionsglied: die Scherfestigkeit aus der Kohäsion entlang der Bruchfläche. Tiefenglied: das Gewicht des Bodens neben dem Fundament (σ′_t), das der Bruchkörper anheben muss. Breitenglied: das Eigengewicht des Bodens im Bruchkörper – es wächst mit der Breite b′.',
        'Cohesion term: the shear strength from cohesion along the failure surface. Depth term: the weight of the soil next to the footing (σ′_t) that the mechanism has to lift. Width term: the self-weight of the soil in the failure mechanism – it grows with the width b′.'),
    ]);
  }
  addStep(ctx, L('Summe der drei Glieder', 'Sum of the three terms'), body);
}

// ---------- Tragfähigkeit ----------

// Wo das Fundament gleitet, die Fuge über die halbe Sohle klafft oder die Formel nicht gilt, ist die Höchstlast nicht
// erreichbar: ein Hinweis mit allen Gründen, dazu die Last, ab der es gleitet (Rechenprüfung 26.12.2026)
function maxLoadLimits(ctx, ft, inp) {
  const f = ctx.f;
  const ml = ft.maxLoad;
  const slides = Boolean(ml.sliding && !ml.sliding.ok);
  const limits = footingMaxLoadNote(ft, `${f.force(ml.slideFrom)} ${ctx.fU}`); // derselbe Text wie in der Karte
  if (!limits) return '';
  let out = given(tx(...limits));
  if (!slides || !(ml.slideFrom > 0)) return out;
  // Beginn des Gleitens: Kraft in der Sohle = Widerstand, nach der Last aufgelöst
  const A = f.len(ft.dims.AEff);
  const cD = f.force(ft.soil.cD);
  const und = !(ft.soil.phiD > EPS);
  const byH = und && Math.abs((ml.slideFrom * tanD(ft.loads.deltaR)) / (ft.dims.AEff * ft.soil.cD) - 1) < 1e-9;
  const a = !byH && inp.alpha > 0 ? plainNum(inp.alpha) : null;
  const d = ft.loads.deltaR > 0 ? plainNum(ft.loads.deltaR) : null;
  const phi = f.angle(ft.soil.phiD);
  const deg = (v) => `${v}^\\circ`;
  const build = (al, de, ph) => {
    const along = a === null ? `\\tan ${de}` : d === null ? `\\sin ${al}` : ml.sliding.down ? `\\sin ${al} - \\tan ${de} \\cdot \\cos ${al}` : `\\tan ${de} \\cdot \\cos ${al} - \\sin ${al}`;
    if (und) return along;
    const across = a === null ? '' : `\\cos ${al} \\cdot `;
    return `${along} - ${across}\\tan ${ph}`;
  };
  const sinA = a === null ? 0 : Math.sin(num(a) * RAD);
  const cosA = a === null ? 1 : Math.cos(num(a) * RAD);
  const t = d === null ? 0 : tanD(d);
  const below = Math.abs(t * cosA - sinA) - (und ? 0 : (cosA + t * sinA) * tanD(phi));
  if (a !== null && d !== null && !und) {
    // Last und Sohle geneigt: in drei kurzen Zeilen, die eine Formel wäre für das Handy zu breit
    const down = ml.sliding.down;
    const kT = Math.abs(t * cosA - sinA);
    const kN = cosA + t * sinA;
    const [sT, sN] = [f.incl(kT), f.incl(kN)];
    const along = (al, de) => (down ? `\\sin ${al} - \\tan ${de} \\cdot \\cos ${al}` : `\\tan ${de} \\cdot \\cos ${al} - \\sin ${al}`);
    out += given(tx('Das Gleiten beginnt, wo die Kraft T_d längs der Sohle so gross ist wie der Widerstand N_d · tan φ_d + A′ · c_d. T_d und N_d wachsen mit V_d:', 'Sliding starts where the force T_d along the base equals the resistance N_d · tan φ_d + A′ · c_d. T_d and N_d grow with V_d:'));
    out += eq(line('\\dfrac{T_d}{V_d}', along('\\alpha', '\\delta_R'), along(deg(a), deg(d)), sT, '', kT, false));
    out += eq(line('\\dfrac{N_d}{V_d}', '\\cos\\alpha + \\tan\\delta_R \\cdot \\sin\\alpha', `\\cos ${deg(a)} + \\tan ${deg(d)} \\cdot \\sin ${deg(a)}`, sN, '', kN, false));
    out += eq(line('E_d', "\\dfrac{A' \\cdot c_d}{T_d/V_d - N_d/V_d \\cdot \\tan\\varphi_d}", `\\dfrac{${A} \\cdot ${cD}}{${sT} - ${sN} \\cdot \\tan ${deg(phi)}}`, f.force(ml.slideFrom), ctx.fU, (num(A) * num(cD)) / (num(sT) - num(sN) * tanD(phi)), false));
    return out;
  }
  out += given(byH // undrainiert zählt H_d gegen die Haftung, auch auf der geneigten Sohle
    ? tx('Das Gleiten beginnt, wo H_d = E_d · tan δ_R so gross ist wie die Haftung A′ · c_d (u = 1):', 'Sliding starts where H_d = E_d · tan δ_R equals the adhesion A′ · c_d (u = 1):')
    : tx('Das Gleiten beginnt, wo die Kraft in der Sohle so gross ist wie der Widerstand gegen Gleiten:', 'Sliding starts where the force in the base equals the sliding resistance:'));
  out += eq(line('E_d', `\\dfrac{A' \\cdot c_d}{${build('\\alpha', '\\delta_R', '\\varphi_d')}}`, `\\dfrac{${A} \\cdot ${cD}}{${build(deg(a), deg(d), deg(phi))}}`, f.force(ml.slideFrom), ctx.fU, (num(A) * num(cD)) / below, false));
  return out;
}

// Probe der Höchstlast: Neigung, i-Faktoren, Bruchspannung und Widerstand bei E_d,max. Ohne diese Werte liess sich
// E_d,max = R_N,d(E_d,max) mit dem Blatt nicht nachrechnen (Rechenprüfung 26.12.2026)
function maxLoadCheck(ctx, ft, inp, Ed) {
  const at = ft.maxLoad.at;
  if (!at) return '';
  const f = ctx.f;
  const fU = ctx.fU;
  const dR = plainNum(ft.loads.deltaR);
  const A = f.len(ft.dims.AEff);
  const cD = f.force(ft.soil.cD);
  const H = f.force(at.H);
  let out = given(tx(
    `Probe mit V_d = E_d,max = ${Ed} ${fU} (Formeln wie in den Schritten Neigungen und Summe der drei Glieder, gerechnet mit ungerundeten Werten):`,
    `Check with V_d = E_d,max = ${Ed} ${fU} (formulas as in the steps Inclinations and Sum of the three terms, calculated with unrounded values):`,
  ));
  out += eq(line('H_d', 'E_{d,\\max} \\cdot \\tan\\delta_R', `${Ed} \\cdot \\tan ${dR}^\\circ`, H, fU, num(Ed) * tanD(dR), false));
  const iText = (v) => (v > 0 ? (isOne(v) ? '1' : f.fac(v)) : '0');
  const names = [];
  if (!(ft.soil.phiD > EPS)) {
    out += eq(`${line('u', "\\dfrac{H_d}{A' \\cdot c_d}", `\\dfrac{${H}}{${A} \\cdot ${cD}}`, f.incl(at.u), '', num(H) / (num(A) * num(cD)), false)}${at.i.c > 0 ? '' : ' > 1'}`);
    out += eq(`i_c = ${iText(at.i.c)}`);
  } else {
    const adh = f.force(ft.loads.adhesion);
    out += eq(line('m', "\\dfrac{H_d}{E_{d,\\max} + A' \\cdot c_d \\cdot \\cot\\varphi_d}", `\\dfrac{${H}}{${Ed} + ${adh}}`, f.incl(at.m), '', num(H) / (num(Ed) + num(adh)), false));
    out += eq(`i_q = ${iText(at.i.q)},\\qquad i_\\gamma = ${iText(at.i.g)},\\qquad i_c = ${iText(at.i.c)}`);
    if (at.icClipped) out += given(tx('i_c wäre nach der Formel negativ: Es zählt 0.', 'By the formula i_c would be negative: 0 counts.'));
  }
  const T = at.terms;
  const shown = [];
  const prods = [];
  const N = ft.N;
  const add = (key, index, value, base) => {
    if (!(value > 0) || !(base > 0)) return;
    shown.push(f.force(value));
    prods.push(`\\Pi_${index} = ${f.fac(T.prod[key])}`);
    names.push(`\\sigma_{f,${index}}`);
  };
  add('c', 'c', T.c, N.Nc);
  add('q', 'q', T.q, N.Nq);
  add('g', '\\gamma', T.g, N.Ng);
  if (prods.length) out += eq(prods.join(',\\qquad '));
  const sf = f.force(at.sigmaF);
  const sum = sumOf(shown);
  out += eq(shown.length > 1 ? line('\\sigma_f', names.join(' + '), sum.tex, sf, 'kN/m^2', sum.calc, false) : `\\sigma_f = ${names[0] ? `${names[0]} = ` : ''}${sf}${unit('kN/m^2')}`);
  const gR = factorText(inp.gammaR);
  out += eq(`${line('R_{N,d}(E_{d,\\max})', ft.strip ? "\\dfrac{b' \\cdot \\sigma_f}{\\gamma_R}" : "\\dfrac{A' \\cdot \\sigma_f}{\\gamma_R}", `\\dfrac{${A} \\cdot ${sf}}{${gR}}`, f.force(at.R), fU, (num(A) * num(sf)) / num(gR), false)} = E_{d,\\max}`);
  return out;
}

function resistanceStep(ctx, ft, inp) {
  const f = ctx.f;
  const dm = ft.dims;
  const fU = ctx.fU;
  const gR = factorText(inp.gammaR);
  const bF = f.len(dm.bForm);
  const lF = f.len(dm.lForm);
  const sf = f.force(ft.sigmaF);
  const R = f.force(ft.R);
  let body = note(tx('Der Widerstand ist die Bruchspannung auf der reduzierten Fläche, geteilt durch den Teilsicherheitsbeiwert γ_R.', 'The resistance is the ultimate bearing pressure on the effective area, divided by the partial factor γ_R.'));
  body += given(tx(`Teilsicherheitsbeiwert γ_R = ${gR}.`, `Partial factor γ_R = ${gR}.`));
  body += res(ft.strip
    ? line('R_{N,d}', "\\dfrac{b' \\cdot \\sigma_f}{\\gamma_R}", `\\dfrac{${bF} \\cdot ${sf}}{${gR}}`, R, fU, (num(bF) * num(sf)) / num(gR))
    : line('R_{N,d}', "\\dfrac{b' \\cdot l' \\cdot \\sigma_f}{\\gamma_R}", `\\dfrac{${bF} \\cdot ${lF} \\cdot ${sf}}{${gR}}`, R, fU, (num(bF) * num(lF) * num(sf)) / num(gR)));
  if (ft.strip) body += note(tx('Streifen: je Meter Länge (l′ = 1 m), R_N,d in kN/m.', 'Strip: per metre of length (l′ = 1 m), R_N,d in kN/m.'));
  const ld = ft.loads;
  const iterated = Boolean(ft.maxLoad && ft.maxLoad.iterated);
  if (iterated && ld.Vk > 0) {
    body += note(tx(`R_N,d gilt für die Bemessungslast V_d = ${f.force(ld.Vd)} ${fU}: Die Lastneigungsfaktoren hängen vom Betrag der Last ab.`, `R_N,d applies to the design load V_d = ${f.force(ld.Vd)} ${fU}: the load inclination factors depend on the magnitude of the load.`));
  }
  body += sub(tx('Höchstlast', 'Maximum load'));
  const Ed = f.force(ft.maxLoad.Ed);
  const limit = ft.maxLoad.limit;
  const sl = ft.maxLoad.slide;
  const edge = ft.maxLoad.sliding && ft.maxLoad.sliding.down ? ['Grenze', 'limit'] : ['Gleitgrenze', 'sliding limit'];
  if (iterated && limit === 'sliding' && sl) {
    // undrainiert: kein E = R_N,d(E) – die Höchstlast ist die Gleitgrenze u = 1 (Prüfrunde 10.12.2026)
    const A = f.len(ft.dims.AEff);
    const cD = f.force(ft.soil.cD);
    const dR = plainNum(ld.deltaR);
    body += given(tx(
      `Undrainiert hängt i_c von u = H_d / (A′ · c_d) ab. Sobald H_d = E_d · tan δ_R die Haftung A′ · c_d übersteigt (u > 1), gleitet das Fundament: i_c = 0. R_N,d springt dort von ${f.force(sl.Rbelow)} auf ${f.force(sl.Rabove)} ${fU} – eine Last, die ihren eigenen Widerstand gerade erreicht, gibt es nicht. Die Höchstlast ist darum die ${edge[0]} u = 1:`,
      `Undrained, i_c depends on u = H_d / (A′ · c_d). As soon as H_d = E_d · tan δ_R exceeds the adhesion A′ · c_d (u > 1), the footing slides: i_c = 0. R_N,d jumps there from ${f.force(sl.Rbelow)} to ${f.force(sl.Rabove)} ${fU} – there is no load that just reaches its own resistance. The maximum load is therefore the ${edge[1]} u = 1:`,
    ));
    body += res(line('E_{d,\\max}', "\\dfrac{A' \\cdot c_d}{\\tan\\delta_R}", `\\dfrac{${A} \\cdot ${cD}}{\\tan ${dR}^\\circ}`, Ed, fU, (num(A) * num(cD)) / tanD(dR)));
    body += note(tx(
      `Bis zur ${edge[0]} ist R_N,d grösser als die Last (${f.force(sl.Rbelow)} ${fU} knapp darunter); darüber ist u > 1 und i_c = 0.`,
      `Up to the ${edge[1]} R_N,d is larger than the load (${f.force(sl.Rbelow)} ${fU} just below it); beyond it u > 1 and i_c = 0.`,
    ));
  } else if (iterated) {
    // undrainiert ändert sich nur i_c
    const [iDe, iEn] = ft.soil.phiD > EPS
      ? ['der Anteil der Kohäsion A′ · c_d · cot φ_d aber nicht: m wird grösser, die i-Faktoren', 'but the cohesion share A′ · c_d · cot φ_d does not: m increases, the i factors']
      : ['die Haftung A′ · c_d aber nicht: u wird grösser, i_c', 'but the adhesion A′ · c_d does not: u increases, i_c'];
    if (limit === 'slides') { // nichts zu suchen: über der Gleitgrenze hängt R_N,d nicht mehr von der Last ab
      body += given(tx('Undrainiert hängt i_c von der Last ab. Über der Gleitgrenze (u > 1) ist i_c = 0: Es trägt nur noch das Tiefenglied, und R_N,d bleibt gleich gross. In diesem Bereich liegt E_d,max.', 'Undrained, i_c depends on the load. Beyond the sliding limit (u > 1) i_c = 0: only the depth term carries and R_N,d stays the same. E_d,max lies in this range.'));
    } else body += given(tx(
      `Mit Kohäsion und Lastneigung hängt der Widerstand von der Last ab: Mit der Last wächst H_d, ${iDe} und R_N,d werden kleiner. Die Höchstlast ist darum die Bemessungslast, die ihren eigenen Widerstand gerade erreicht – E_d = R_N,d(E_d), gefunden durch Halbieren (von Hand: Last annehmen, R_N,d ausrechnen, Last anpassen).`,
      `With cohesion and load inclination the resistance depends on the load: with the load H_d grows, ${iEn} and R_N,d decrease. The maximum load is therefore the design load that just reaches its own resistance – E_d = R_N,d(E_d), found by bisection (by hand: assume a load, calculate R_N,d, adjust the load).`,
    ));
    body += res(`E_{d,\\max} = R_{N,d}(E_{d,\\max}) = ${underlined(`${Ed}${unit(fU)}`)}`);
    if (ld.Vk > 0) body += maxLoadCheck(ctx, ft, inp, Ed); // ohne Last stehen diese Werte schon in den Schritten davor
  } else {
    body += res(`E_{d,\\max} = R_{N,d} = ${underlined(`${Ed}${unit(fU)}`)}`);
  }
  let gF;
  if (ld.Vk > 0) {
    gF = f.fac(ld.gammaF);
    body += eq(line('\\gamma_F', '\\dfrac{V_d}{V_k}', `\\dfrac{${f.force(ld.Vd)}}{${plainNum(ld.Vk)}}`, gF, '', num(f.force(ld.Vd)) / num(plainNum(ld.Vk)), false));
    body += given(tx('γ_F ist das Mittel aus γ_G und γ_Q nach dem Anteil der Lasten.', 'γ_F is the mean of γ_G and γ_Q by the share of the loads.'));
  } else {
    gF = factorText(ld.gammaF);
    body += given(tx(`Ohne Last: γ_F = γ_G = ${gF}.`, `Without load: γ_F = γ_G = ${gF}.`));
  }
  // mit Lasten als E_d,max · V_k / V_d: geht mit den gezeigten Zahlen auf (Prüfrunde 5, O3: γ_F mit 3 Stellen lag daneben)
  if (ld.Vk > 0) {
    body += res(line('E_{k,\\max}', '\\dfrac{E_{d,\\max}}{\\gamma_F} = E_{d,\\max} \\cdot \\dfrac{V_k}{V_d}', `${Ed} \\cdot \\dfrac{${plainNum(ld.Vk)}}{${f.force(ld.Vd)}}`, f.force(ft.maxLoad.Ek), fU, (num(Ed) * num(plainNum(ld.Vk))) / num(f.force(ld.Vd))));
  } else {
    body += res(line('E_{k,\\max}', '\\dfrac{E_{d,\\max}}{\\gamma_F}', `\\dfrac{${Ed}}{${gF}}`, f.force(ft.maxLoad.Ek), fU, num(Ed) / num(gF)));
  }
  const same = ld.Vk > 0
    ? tx('E_k,max ist die grösste charakteristische Last mit derselben Aufteilung V_Q/V_G, Ausmitte und Neigung δ_R.', 'E_k,max is the largest characteristic load with the same split V_Q/V_G, eccentricity and inclination δ_R.')
    : tx('E_k,max ist die grösste charakteristische Last mit dieser Ausmitte und Neigung δ_R, alles als ständige Last.', 'E_k,max is the largest characteristic load with this eccentricity and inclination δ_R, all as permanent load.');
  body += given(iterated ? same : `${same} ${tx('Die Korrekturfaktoren hängen hier nicht vom Betrag der Last ab, darum ist E_d,max = R_N,d.', 'Here the correction factors do not depend on the magnitude of the load, hence E_d,max = R_N,d.')}`);
  body += maxLoadLimits(ctx, ft, inp);
  if (ctx.explain) {
    body += why(tx('Wozu die Höchstlast?', 'What is the maximum load for?'), [
      tx('Sie zeigt, wie viel das Fundament mit diesen Abmessungen tragen könnte: E_d,max auf dem Niveau der Bemessungswerte, E_k,max als charakteristische Last – zum Vergleich mit einer Stützenlast.',
        'It shows how much the footing could carry with these dimensions: E_d,max at the level of design values, E_k,max as a characteristic load – for comparison with a column load.'),
    ]);
  }
  addStep(ctx, L('Widerstand und Höchstlast', 'Resistance and maximum load'), body);
}

function proofStep(ctx, ft) {
  const f = ctx.f;
  const v = ft.verdict;
  const fU = ctx.fU;
  // Gleitet das Fundament oder gilt die Formel nicht (β ≥ φ_d), ist „E ≤ R“ kein erfüllter Nachweis
  const invalid = [
    ft.sliding && ft.sliding.down ? tx('Das Fundament gleitet die geneigte Sohle hinunter (siehe Neigungen).', 'The footing slides down the inclined base (see inclinations).')
      : ft.sliding && ft.sliding.ok === false ? tx('Das Fundament gleitet unter der Horizontallast H_d (siehe Neigungen).', 'The footing slides under the horizontal load H_d (see inclinations).') : '',
    // wie die Kopfzeile (footingFaults in app.js), die hier schon ✕ zeigte (Rechenprüfung 26.12.2026)
    ft.pressure && ft.pressure.halfOk === false ? tx('Die Fuge klafft über mehr als die halbe Sohle (siehe Sohldruck).', 'The joint opens beyond half the base (see base pressure).') : '',
    ft.slopeValid === false ? tx('Das Gelände ist mindestens so steil wie φ_d: Die Formel gilt nicht.', 'The ground is at least as steep as φ_d: the formula does not apply.') : '',
  ].filter(Boolean);
  const ok = Boolean(v.ok);
  // Stellen wie die gezeigten Kräfte, so viele mehr, dass Zahl und Urteil zusammenpassen
  const base = ctx.d >= 2 ? ctx.d : Math.max(ctx.d, decimalsOf(f.force(v.E)), decimalsOf(f.force(v.R)));
  const t = verdictTexts(v.E, v.R, ok, base, 'le', null);
  let body = note(tx('Nachweis der Tragfähigkeit (Grundbruch): Der Bemessungswert der Last darf den Widerstand nicht übersteigen.', 'Bearing capacity check: the design value of the load must not exceed the resistance.'));
  body += verdictRow(res(`E_{N,d} = ${underlined(`${t.value}${unit(fU)}`)} ${ok ? '\\le' : '>'} \\mathord{R_{N,d} = ${t.limit}${unit(fU)}${ok && invalid.length ? '' : checkMark(ok)}}`), ok && !invalid.length);
  if (finite(v.eta) && num(t.limit) > 0) {
    const eta = ratioText(v.eta);
    body += eq(line('\\eta', '\\dfrac{E_{N,d}}{R_{N,d}}', `\\dfrac{${t.value}}{${t.limit}}`, eta, '', num(t.value) / num(t.limit), false));
    body += note(tx(`Ausnutzung ${percentText(v.eta)} %.`, `Utilisation ${percentText(v.eta)} %.`));
  }
  if (invalid.length) body += given(`${invalid.join(' ')} ${tx('Der Nachweis ist damit nicht erfüllt.', 'The check is therefore not satisfied.')}`);
  if (ok && invalid.length) {
    // kein Satz „nachgewiesen“
  } else if (ok) {
    body += note(tx('Die Tragfähigkeit ist nachgewiesen.', 'The bearing capacity is verified.'));
  } else {
    body += warnHtml(ctx, ['ftBelowRequired']);
    // Streifen: je Meter gerechnet, länger hilft nicht; mittiger und weniger geneigt nur, wo es etwas gibt
    const de = [ft.strip ? 'Fundament breiter' : 'Fundament breiter oder länger', 'tiefer gründen', 'Last kleiner'];
    const en = [ft.strip ? 'wider footing' : 'wider or longer footing', 'deeper foundation', 'smaller load'];
    if (ft.dims.eb > 0 || ft.dims.el > 0) { de.push('Last mittiger'); en.push('less eccentric load'); }
    if (ft.loads.deltaR > 0) { de.push('Last weniger geneigt'); en.push('less inclined load'); }
    body += given(tx(`Abhilfe: ${de.join(', ')}.`, `Remedies: ${en.join(', ')}.`));
  }
  if (ctx.explain) {
    body += why(tx('Was heisst η?', 'What does η mean?'), [
      tx('η = E_N,d / R_N,d ist die Ausnutzung des Widerstands. η ≤ 1 heisst: Die Last ist nicht grösser als der Widerstand gegen Grundbruch – die Sicherheit steckt schon in den Teilsicherheitsbeiwerten.',
        'η = E_N,d / R_N,d is the utilisation of the resistance. η ≤ 1 means: the load is not larger than the bearing resistance – the safety is already contained in the partial factors.'),
    ]);
  }
  addStep(ctx, L('Nachweis', 'Check'), body);
}

// ---------- Setzung ----------

// Formel des Spannungseinflusses unter einer Ecke: in „Prüfung“ offen (Entscheid des Nutzers 25.12.2026, Lesertest: Dort stand
// nicht, was I(ζ) ist), sonst zugeklappt
function cornerDetails(strip, open, check = '') {
  const summary = escapeHtml(L('Spannungseinfluss unter einer Ecke (Steinbrenner)', 'Stress influence below a corner (Steinbrenner)'));
  const formula = (strip
    ? eq('I(\\zeta) = 2 \\cdot I_E(y_K) + 2 \\cdot {I_E(b - y_K)}')
    : eq('I(\\zeta) = {I_E(x_K, y_K)} + {I_E(l - x_K, y_K)} + {I_E(x_K, b - y_K)} + {I_E(l - x_K, b - y_K)}'))
    + (strip
    ? eq('I_E = \\dfrac{1}{2\\pi} \\left[\\arctan\\dfrac{y}{z} + \\dfrac{y \\cdot z}{y^2 + z^2}\\right]')
    : eq('I_E = \\dfrac{1}{2\\pi} \\left[\\arctan\\dfrac{x y}{z R} + \\dfrac{x y z}{R} \\cdot Q\\right]')
      + eq('Q = \\dfrac{1}{x^2 + z^2} + \\dfrac{1}{y^2 + z^2}') + eq('R = \\sqrt{x^2 + y^2 + z^2}'));
  const text = (strip
    ? tx('Streifen (x → ∞): y ist der Abstand von K zum Rand, z = ζ die Tiefe unter der Sohle. Für K zählen beide Ränder, je doppelt (zwei Ecken).', 'Strip (x → ∞): y is the distance from K to the edge, z = ζ the depth below the base. For K both edges count, each twice (two corners).')
    : tx('x × y: Rechteck mit einer Ecke im Punkt K, z = ζ: Tiefe unter der Sohle. K teilt die Sohle in vier Rechtecke; I ist die Summe ihrer Eckwerte.', 'x × y: rectangle with one corner at point K, z = ζ: depth below the base. K divides the base into four rectangles; I is the sum of their corner values.')) + check;
  if (open) return formula + given(`${tx('I(ζ) ist der Spannungseinfluss im Punkt K in der Tiefe ζ unter der Sohle.', 'I(ζ) is the stress influence at point K at depth ζ below the base.')} ${text}`);
  return `<details class="sol-details"><summary>${summary}</summary>${formula}${note(text)}</details>`;
}

function settlementSteps(ctx, ft, inp) {
  const f = ctx.f;
  const st = ft.settlement;
  if (!st) {
    const html = warnHtml(ctx, ['ftSettlementNoME']);
    addStep(ctx, L('Setzung nicht berechnet', 'Settlement not calculated'), html || given(tx('Die Setzung liess sich nicht rechnen.', 'The settlement could not be calculated.')));
    return;
  }
  const rows = Array.isArray(st.rows) ? st.rows : [];
  const strip = ft.strip;
  const b = f.input(st.b);
  const k = plainNum(st.kPoint);
  // 1 Setzungsbeiwert
  let body = note(tx(
    'Die Setzung wird am kennzeichnenden Punkt K gerechnet: Dort setzt sich eine gleichmässig verteilte (schlaffe) Last etwa gleich stark wie ein starres Fundament.',
    'The settlement is calculated at the characteristic point K: there a uniformly distributed (flexible) load settles about as much as a rigid footing.',
  ));
  if (strip) {
    body += eq(line('y_K', `${k} \\cdot b`, `${k} \\cdot ${b}`, f.len3(st.kPoint * st.b), 'm', num(k) * num(b), false));
    body += given(tx(`K ist der kennzeichnende Punkt. Er liegt ${k} · b vom Rand entfernt.`, `K is the characteristic point. It lies ${k} · b from the edge.`));
  } else {
    const l = f.input(st.a);
    body += eq(line('x_K', `${k} \\cdot l`, `${k} \\cdot ${l}`, f.len3(st.kPoint * st.a), 'm', num(k) * num(l), false));
    body += eq(line('y_K', `${k} \\cdot b`, `${k} \\cdot ${b}`, f.len3(st.kPoint * st.b), 'm', num(k) * num(b), false));
    body += given(tx(`K ist der kennzeichnende Punkt. Er liegt auf der Diagonale, ${k} · l und ${k} · b von den Rändern einer Ecke entfernt.`, `K is the characteristic point. It lies on the diagonal, ${k} · l and ${k} · b from the edges at one corner.`));
  }
  body += given(tx(`Einflusstiefe z_s = ${f.input(st.zs)} m unter der Sohle (Eingabe; bis zur unnachgiebigen Schicht bzw. Grenztiefe).`, `Influence depth z_s = ${f.input(st.zs)} m below the base (input; down to the rigid layer or limiting depth).`));
  body += eq('J_s(z) = \\dfrac{1}{b} \\int_0^{z} I(\\zeta)\\,d\\zeta');
  body += note(tx(
    'I(ζ) ist der Spannungseinfluss im Punkt K in der Tiefe ζ unter der Sohle: der Anteil des Sohldrucks, der dort noch ankommt. J_s wird numerisch integriert.',
    'I(ζ) is the stress influence at point K at depth ζ below the base: the share of the base pressure that still arrives there. J_s is integrated numerically.',
  ));
  // Werte zum Kontrollieren der eigenen Rechnung (Rechenprüfung 26.12.2026: Bei ζ = 0 teilt die Formel durch null)
  const depths = [0.5 * st.b, st.b, 2 * st.b].filter((z) => z < st.zs - 1e-9).concat(st.zs);
  const values = depths.map((z) => `I(${f.len(z)}\u00a0m) = ${fixed(influenceK(st.a, st.b, z, st.kPoint), 3)}`).join('; ');
  body += cornerDetails(strip, ctx.mode === 'exam', ` ${tx(
    `arctan im Bogenmass. An der Sohle ist I(0) = 1. Zur Kontrolle: ${values}. Integriert wird numerisch, zum Beispiel nach Simpson, nahe der Sohle in kleinen Schritten.`,
    `arctan in radians. At the base I(0) = 1. To check: ${values}. The integration is numerical, for example by Simpson, with small steps near the base.`,
  )}`);
  const lb = strip ? '∞' : fixed(st.a / st.b, 2);
  const zb = fixed(st.zs / st.b, 2);
  body += given(tx(
    `Von Hand: J_s aus einer Tafel für den kennzeichnenden Punkt ablesen (zum Beispiel nach Kany), mit l/b = ${lb} und z/b${rows.length > 1 ? ` je Schichtgrenze (z_s/b = ${zb})` : ` = ${zb}`}.`,
    `By hand: read J_s from a chart for the characteristic point (for example by Kany), with l/b = ${lb} and z/b${rows.length > 1 ? ` for each layer boundary (z_s/b = ${zb})` : ` = ${zb}`}.`,
  ));
  const Js = f.fac(st.Js);
  if (rows.length > 1) {
    const dJ = [];
    const trs = rows.map((r) => {
      const d = f.fac(r.dJs);
      dJ.push(d);
      return `<tr>${td(String(r.nr), false)}${td(`${htmlNum(f.input(r.zTop))} – ${htmlNum(f.input(r.zBot))}`)}${td(htmlNum(f.fac(r.JsTop)))}${td(htmlNum(f.fac(r.JsBot)))}${td(htmlNum(d))}</tr>`;
    });
    const foot = `<tr class="sum">${td('Σ', false)}${td('')}${td('')}${td('')}${td(htmlNum(Js))}</tr>`;
    body += tableHtml('gb-sol-foot-js', [th(escapeHtml(L('Schicht', 'Layer')), false), th('z'), th(L('J<sub>s</sub>(z<sub>o</sub>)', 'J<sub>s</sub>(z<sub>t</sub>)')), th(L('J<sub>s</sub>(z<sub>u</sub>)', 'J<sub>s</sub>(z<sub>b</sub>)')), th('ΔJ<sub>s</sub>')], trs, foot);
    body += unitsLine(tx('z: Tiefe unter der Sohle von z_o bis z_u in m; ΔJ_s = J_s(z_u) − J_s(z_o), mit ungerundeten Werten', 'z: depth below the base from z_t (top) to z_b (bottom) in m; ΔJ_s = J_s(z_b) − J_s(z_t), with unrounded values'));
    const sum = sumOf(dJ);
    body += res(line('J_s', '\\sum \\Delta J_{s,i}', sum.tex, Js, '', sum.calc));
  } else {
    const zs = rows.length ? f.input(rows[0].zBot) : f.input(st.zs);
    body += res(`J_s = J_s(${zs}\\,\\text{m}) = ${underlined(Js)}`);
  }
  if (ctx.explain) {
    body += why(tx('Was ist J_s?', 'What is J_s?'), [
      tx('Der Druck unter dem Fundament breitet sich in die Tiefe aus und nimmt dabei ab. J_s fasst das in einer Zahl zusammen: Er hängt von der Form (l/b), von der Tiefe z/b und von der Lage des Punkts ab. Mal p · b / M_E gibt er die Setzung bis zur Tiefe z.',
        'The pressure below the footing spreads with depth and decreases. J_s sums this up in one number: it depends on the shape (l/b), on the depth z/b and on the position of the point. Multiplied by p · b / M_E it gives the settlement down to depth z.'),
    ]);
  }
  addStep(ctx, L('Setzungsbeiwert', 'Settlement coefficient'), body);

  // 2 Sohldruck und Setzung
  let body2 = note(tx('Für die Setzung zählt die charakteristische Last, mittig auf der ganzen Fläche.', 'For the settlement the characteristic load counts, concentric on the whole area.'));
  const Vk = plainNum(ft.loads.Vk);
  const p = f.force(st.p);
  const pLine = strip
    ? line('p = \\sigma', '\\dfrac{V_k}{b}', `\\dfrac{${Vk}}{${b}}`, p, 'kN/m^2', num(Vk) / num(b), !st.net)
    : line('p = \\sigma', '\\dfrac{V_k}{b \\cdot l}', `\\dfrac{${Vk}}{${b} \\cdot ${f.input(st.a)}}`, p, 'kN/m^2', num(Vk) / (num(b) * num(f.input(st.a))), !st.net);
  body2 += st.net ? eq(pLine) : res(pLine);
  body2 += given(st.net
    ? tx('Aushubentlastung: Vom Sohldruck p wird die wirksame Spannung des ausgehobenen Bodens abgezogen. γ′_i ist über dem GWS γ, darunter γ − γ_w.', 'Excavation unloading: the effective stress of the excavated soil is subtracted from the base pressure p. γ′_i is γ above the GWL and γ − γ_w below it.')
    : tx('Ohne Aushubentlastung: Es zählt der ganze Sohldruck, das Gewicht des ausgehobenen Bodens ist nicht abgezogen.', 'Without excavation unloading: the full base pressure counts, the weight of the excavated soil is not subtracted.'));
  let pSym = 'p';
  let pShown = p;
  if (st.net) {
    pSym = 'p_0';
    const parts = Array.isArray(ft.soil.overburden) ? ft.soil.overburden : [];
    const removed = f.force(st.sigmaRemoved);
    // wirksam: unter dem GWS γ′ = γ − γ_w (passend zu V ohne Auftrieb), ohne q und ohne Beiwert
    const gw = plainNum(GAMMA_W);
    const terms = parts.map((part) => `${part.wet ? `(${plainNum(part.gamma)} - ${gw})` : plainNum(part.gamma)} \\cdot ${f.input(part.h)}`);
    const calc = parts.reduce((s, part) => s + (part.wet ? part.gamma - GAMMA_W : part.gamma) * num(f.input(part.h)), 0);
    if (terms.length) body2 += eq(line("\\sum \\gamma'_i \\cdot h_i", '', terms.join(' + '), removed, 'kN/m^2', calc, false));
    else body2 += eq(`\\sum \\gamma'_i \\cdot h_i = 0`);
    pShown = f.force(st.p0);
    body2 += res(line('p_0', "p - \\sum \\gamma'_i \\cdot h_i", `${p} - ${removed}`, pShown, 'kN/m^2', num(p) - num(removed)));
    body2 += note(tx(
      'Der Boden über der Sohle ist ausgehoben; es zählt nur die Mehrbelastung. Abgezogen wird ohne Auflast q und ohne Beiwert.',
      'The soil above the base has been removed; only the additional load counts. The subtraction is without surcharge q and without factor.',
    ));
  }
  body2 += warnHtml(ctx, ['ftSettlementEccentric', 'ftNetZero']);
  if (!(st.p0 > 0)) {
    body2 += res(`s = ${underlined(`0${unit('cm')}`)}`);
    addStep(ctx, L('Sohldruck und Setzung', 'Base pressure and settlement'), body2);
    return;
  }
  if (rows.length > 1) body2 += eq(`s = \\dfrac{${pSym} \\cdot b}{1000} \\cdot \\sum \\dfrac{\\Delta J_{s,i}}{M_{E,i}}`);
  else if (rows.length) body2 += given(tx(`Bis z_s = ${f.input(st.zs)} m unter der Sohle liegt nur Schicht ${rows[0].nr}: Es zählt ihr Steifemodul M_E = ${plainNum(rows[0].ME)} MN/m².`, `Down to z_s = ${f.input(st.zs)} m below the base there is only layer ${rows[0].nr}: its constrained modulus M_E = ${plainNum(rows[0].ME)} MN/m² counts.`));
  body2 += given(tx('Die 1000 rechnet M_E von MN/m² in kN/m² um; s kommt in m heraus.', 'The 1000 converts M_E from MN/m² to kN/m²; s results in m.'));
  const sCm = f.force(st.sCm);
  if (rows.length > 1) {
    const shown = [];
    const trs = rows.map((r) => {
      const s = f.force(r.s * 100);
      shown.push(s);
      return `<tr>${td(String(r.nr), false)}${td(htmlNum(f.fac(r.dJs)))}${td(plainNum(r.ME))}${td(htmlNum(s))}</tr>`;
    });
    const foot = `<tr class="sum">${td('Σ', false)}${td(htmlNum(f.fac(st.Js)))}${td('')}${td(htmlNum(sCm))}</tr>`;
    body2 += tableHtml('gb-sol-foot-settle', [th(escapeHtml(L('Schicht', 'Layer')), false), th('ΔJ<sub>s</sub>'), th('M<sub>E</sub>'), th('s<sub>i</sub>')], trs, foot);
    body2 += unitsLine(tx('M_E in MN/m², s_i in cm', 'M_E in MN/m², s_i in cm'));
    const r0 = rows[0];
    const d0 = f.fac(r0.dJs);
    const s0 = f.meter(r0.s);
    body2 += eq(`${line(`s_{${r0.nr}}`, '', `\\dfrac{${pShown} \\cdot ${b} \\cdot ${d0}}{1000 \\cdot ${plainNum(r0.ME)}}`, s0, 'm', (num(pShown) * num(b) * num(d0)) / (1000 * r0.ME), false)} = ${shown[0]}${unit('cm')}`);
    const sum = sumOf(shown);
    body2 += res(line('s', '\\sum s_i', sum.tex, sCm, 'cm', sum.calc));
    if (finite(st.MEeq)) {
      // mit Zahlen, solange der Nenner in die Zeile passt
      const few = rows.length <= 3;
      const parts = rows.map((r) => [f.fac(r.dJs), plainNum(r.ME)]);
      const nums = few ? `\\dfrac{${f.fac(st.Js)}}{${parts.map(([j, e]) => `${j} / ${e}`).join(' + ')}}` : '';
      const calcME = few ? num(f.fac(st.Js)) / parts.reduce((s, [j, e]) => s + num(j) / num(e), 0) : st.MEeq;
      body2 += eq(line('M_{E,m}', '\\dfrac{J_s}{\\sum \\Delta J_{s,i} / M_{E,i}}', nums, f.force(st.MEeq), 'MN/m^2', calcME, false));
      body2 += given(tx(`M_E,m ist der gleichwertige Steifemodul: Mit ihm gilt s = ${pSym} · b · J_s / (1000 · M_E,m).`, `M_E,m is the equivalent constrained modulus: with it, s = ${pSym} · b · J_s / (1000 · M_E,m).`));
    }
  } else {
    const ME = rows.length ? plainNum(rows[0].ME) : '';
    const Js = f.fac(st.Js);
    const sM = f.meter(st.s);
    const calc = (num(pShown) * num(b) * num(Js)) / (1000 * num(ME));
    body2 += res(`${line('s', `\\dfrac{${pSym} \\cdot b \\cdot J_s}{1000 \\cdot M_E}`, `\\dfrac{${pShown} \\cdot ${b} \\cdot ${Js}}{1000 \\cdot ${ME}}`, sM, 'm', calc, false)} = ${underlined(`${sCm}${unit('cm')}`)}`);
  }
  if (ctx.explain) {
    body2 += why(tx('Warum ΔJ_s je Schicht?', 'Why ΔJ_s for each layer?'), [
      tx('Jede Schicht wird nur in ihrem Tiefenbereich zusammengedrückt; ihr Anteil am Spannungseinfluss ist J_s(z_u) − J_s(z_o). Geteilt durch ihren Steifemodul und über alle Schichten zusammengezählt gibt das die ganze Setzung. Eine weiche Schicht zählt darum stärker, als ihre Dicke allein vermuten lässt.',
        'Each layer is only compressed within its depth range; its share of the stress influence is J_s(z_b) − J_s(z_t). Divided by its constrained modulus and added over all layers this gives the total settlement. A soft layer therefore counts more than its thickness alone suggests.'),
    ]);
  }
  addStep(ctx, L('Sohldruck und Setzung', 'Base pressure and settlement'), body2);
}

// Hinweis oben bei 0/1 Stellen (wie die übrigen Lösungswege)
function roundingLine(d) {
  const text = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in der Karte; Lasten und Spannungen mit drei gültigen Ziffern, Faktoren mit drei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the card; loads and stresses with three significant digits, factors with three decimal places so that the calculation can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in der Karte; Lasten und Spannungen mit drei gültigen Ziffern, Faktoren mit drei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the card; loads and stresses with three significant digits, factors with three decimal places so that the calculation can be followed.');
  return `<p class="gb-muted sol-rounding">${escapeHtml(text)}</p>`;
}

// ---------- Einstieg ----------

// Stufe „Erklärt“: dazu je Schritt die Box „Begriffe“ (js/terms.js) – „Übersicht“ und „Prüfung“ bleiben, wie sie sind
export function footingSolution(model, ft, opts = {}) {
  const out = footingSolutionSteps(model, ft, opts);
  if (!opts || opts.mode !== 'explain' || !out || typeof out.html !== 'string') return out;
  return { ...out, html: withTerms(out.html, termsFor('footing')) };
}

function footingSolutionSteps(model, ft, opts = {}) {
  const ctx = solutionContext(opts && typeof opts === 'object' ? opts : {});
  ctx.model = model;
  ctx.f = formats(ctx);
  ctx.m3 = Math.max(3, ctx.d);
  ctx.warnings = [];
  ctx.placed = new Set();
  const title = L('Fundament', 'Footing');
  try {
    if (!ft || typeof ft !== 'object' || !ft.dims) {
      const errors = ft && Array.isArray(ft.errors) ? ft.errors : [];
      const text = errors.length
        ? `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${msgList(errors, ctx.d)}`
        : escapeHtml(L('Noch kein Ergebnis des Fundaments – zuerst die Eingaben vervollständigen.', 'No footing result yet – complete the input first.'));
      hintStep(ctx, title, text);
      return finish(ctx);
    }
    if (!ft.ok || !ft.soil || !ft.loads || !ft.N || !ft.factors || !ft.terms) {
      const errors = Array.isArray(ft.errors) ? ft.errors : [];
      const list = errors.length ? msgList(errors, ctx.d) : escapeHtml(L('Die Tragfähigkeit liess sich nicht rechnen.', 'The bearing capacity could not be calculated.'));
      hintStep(ctx, title, `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${list}`);
      return finish(ctx);
    }
    const inp = footingInput(model).input;
    if (!inp) {
      hintStep(ctx, title, escapeHtml(L('Die Eingaben des Fundaments sind unvollständig.', 'The footing input is incomplete.')));
      return finish(ctx);
    }
    ctx.warnings = Array.isArray(ft.warnings) ? ft.warnings : [];
    ctx.fU = ft.strip ? 'kN/m' : 'kN';
    if (ctx.d < 2) ctx.blocks.push(roundingLine(ctx.d));

    ctx.part = 'footGeo';
    footingStep(ctx, ft, inp);
    soilStep(ctx, ft, inp);
    ctx.part = 'footPressure';
    if (ft.pressure) pressureStep(ctx, ft);
    areaStep(ctx, ft);
    ctx.part = 'footN';
    nStep(ctx, ft);
    ctx.part = 'footFactors';
    shapeDepthStep(ctx, ft);
    inclinationStep(ctx, ft, inp);
    ctx.part = 'footSigma';
    overburdenStep(ctx, ft, inp);
    termsStep(ctx, ft);
    ctx.part = 'footProof';
    resistanceStep(ctx, ft, inp);
    if (ft.verdict) proofStep(ctx, ft);
    if (inp.zs !== null && ft.loads.Vk > 0) {
      ctx.part = 'footSettle';
      settlementSteps(ctx, ft, inp);
    }
    // Hinweise, die keinen Platz gefunden haben (neue Codes), nicht verschlucken
    const rest = ctx.warnings.filter((w) => w && !ctx.placed.has(w));
    if (rest.length) {
      ctx.part = null;
      hintStep(ctx, L('Weitere Hinweise', 'Further notes'), msgList(rest, ctx.d));
    }
    // derselbe Satz wie in der Karte: ohne Setzung nichts zu ihrem Grenzwert, und gleitet es schon, kein „Gleiten“
    closeLast(ctx, given(tx(...footingNotChecked(ft))));
    return finish(ctx);
  } catch (error) {
    // Nie den ganzen Lösungsweg verlieren: was schon steht, bleibt; dazu ein Hinweis
    if (typeof console !== 'undefined' && opts && opts.debug) console.error(error);
    ctx.part = null;
    hintStep(ctx, title, escapeHtml(L('Dieser Teil des Lösungswegs liess sich nicht erstellen.', 'This part of the worked solution could not be created.')));
    return finish(ctx);
  }
}
