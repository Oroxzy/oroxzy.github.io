// Lösungsweg der mehrfach verankerten Wand (Ergebnis von anchored-wall.js in sheet.beam): System und Bauzustände, Erddruck,
// Lastfigur, Durchlaufträger im Endzustand, alle Bauzustände, massgebende Werte, Fussauflager. W_erf, Profil,
// hydraulischer Grundbruch und massgebende Tiefe schreibt solution-sheet.js wie bei der Tabelle Kap. 8; es ruft die drei
// Teile hier in seiner Reihenfolge auf. Läuft ohne DOM (Node-Tests: tests-anchored.js).
import { L } from './i18n.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { eq, res, note, given, why, underlined, unit, relation, checkMark, subReq } from '../shared/steps.js';
import { finite, tx, sk, hold, plainNum, factorText, stepText, addStep, sumTex } from './solution-base.js';
import { sketchLast } from './solution-sketch.js';
import { activeLoads, clipLoads, loadForce, loadMoment, PASSIVE_FACTOR, TOE_FACTOR } from './anchored-wall.js';
import './solution-sketch-anchored.js';

const cellHtml = (text, num = true) => `<td${num ? ' class="num"' : ''}>${text}</td>`;
const table = (head, rows, cls = '') => `<div class="gb-table-wrap"><table class="sol-table${cls ? ` ${cls}` : ''}"><thead><tr>${head.map(([text, num = true]) => `<th${num ? ' class="num"' : ''}>${text}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const strong = (text, on) => (on ? `<strong>${text}</strong>` : text);
const minus = (text) => String(text).replace(/^-/, '−');
const figureName = (figure) => (figure === 'trap' ? L('Trapez', 'trapezium') : L('Rechteck', 'rectangle'));
const stageName = (stage) => (stage.nr === 0 ? L('Voraushub', 'First excavation') : `${L('Bauzustand', 'Stage')} ${stage.nr}`);
const fullName = (stage) => (stage.figure ? `${stageName(stage)}, ${figureName(stage.figure)}` : stageName(stage));
const same = (a, b) => finite(a) && finite(b) && Math.abs(a - b) <= 1e-9;
const data = (ctx, sheet, more = {}) => ({ sheet, model: ctx.model, decimals: ctx.d, ...more });

function systemStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  let body = given(tx('Vorbemessung, keine Ausführungsstatik.', 'Preliminary design, not a construction design.'));
  body += note(tx(
    'Die Wand wird von oben nach unten gebaut: ausheben, Anker setzen, weiter ausheben. Jeder dieser Zustände ist ein eigenes System und wird für sich gerechnet; am Schluss zählt je Anker und für das Moment der grösste Wert.',
    'The wall is built from top to bottom: excavate, install an anchor, excavate further. Each of these stages is a system of its own and is calculated separately; in the end the largest value counts for each anchor and for the moment.',
  ));
  const depths = wall.anchors.map((z, i) => `z_${i + 1}\u00a0=\u00a0${length(z, d)}\u00a0m`).join(', ');
  body += given(tx(
    `Wandhöhe H = ${length(sheet.H, d)} m, Einbindetiefe T = ${length(sheet.T, d)} m; Anker auf ${depths} unter OK Gelände. Voraushub unter die nächste Lage Δ = ${length(wall.overdig, d)} m.`,
    `Wall height H = ${length(sheet.H, d)} m, embedment depth T = ${length(sheet.T, d)} m; anchors at ${depths} below ground level. Excavation below the next level Δ = ${length(wall.overdig, d)} m.`,
  ));
  const rows = wall.table.map((t) => {
    const next = wall.anchors[t.nr];
    const how = t.last ? 'H' : next + wall.overdig > sheet.H + 1e-9 ? `H (z<sub>${t.nr + 1}</sub> + Δ ${escapeHtml(L('läge tiefer', 'would be deeper'))})` : `z<sub>${t.nr + 1}</sub> + Δ = ${length(next, d)} + ${length(wall.overdig, d)}`;
    const set = t.nr === 0 ? L('kein Anker', 'no anchor') : t.nr === 1 ? L('Anker 1', 'anchor 1') : L(`Anker 1 bis ${t.nr}`, `anchors 1 to ${t.nr}`);
    return `<tr data-sk="s${t.nr}">${cellHtml(t.nr === 0 ? escapeHtml(L('0 (Voraushub)', '0 (first dig)')) : t.nr, false)}${cellHtml(escapeHtml(set), false)}${cellHtml(how, false)}${cellHtml(length(t.h, d))}</tr>`;
  });
  body += table([[escapeHtml(L('Bauzustand', 'Stage')), false], [escapeHtml(L('gesetzt', 'installed')), false], [escapeHtml(L('Aushub', 'excavation')), false], ['h [m]']], rows);
  body += given(tx(
    `Fussauflager: ${wall.foot === 'zero' ? 'gelenkig im Lastnullpunkt unter der Sohle (dort hebt der Erdwiderstand durch 1.5 den Druck von hinten auf)' : 'gelenkig in der Aushubsohle'}. Teilsicherheitsbeiwert γ_G = ${factorText(wall.gammaG)}.`,
    `Toe support: ${wall.foot === 'zero' ? 'hinged at the point of zero load below the base (where the passive resistance divided by 1.5 cancels the pressure from behind)' : 'hinged at excavation level'}. Partial factor γ_G = ${factorText(wall.gammaG)}.`,
  ));
  if (ctx.explain) {
    body += why(tx('Was kann diese Vorbemessung nicht?', 'What can this preliminary design not do?'), [
      tx('Sie liefert die Grössenordnung von Ankerkraft, Moment und Einbindetiefe. Nicht nachgewiesen sind: die Länge und die Tragkraft der Anker, die tiefe Gleitfuge, der Geländebruch, die Verformungen und die Vorspannung.',
        'It gives the order of magnitude of anchor force, moment and embedment. Not checked are: length and resistance of the anchors, the deep slip surface, overall stability, deformations and prestressing.'),
      tx('Für die Ausführung rechnet eine Fachperson mit der Steifigkeit von Wand und Boden (Bettungsmodul oder finite Elemente).',
        'For construction a specialist calculates with the stiffness of wall and soil (subgrade reaction or finite elements).'),
    ]);
  }
  addStep(ctx, L('System und Bauzustände', 'System and construction stages'), body);
  sketchLast(ctx, 'wallStages', data(ctx, sheet));
}

function pressureStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const end = wall.final;
  const loads = activeLoads(end.pressures.ep).filter((p) => p.z0 < end.h - 1e-9);
  const least = loads.some((p) => p.min);
  const cohesion = loads.some((p) => p.part.c > 0);
  let body = note(tx(
    'Zuerst der aktive Erddruck nach Coulomb, Schicht für Schicht, von OK Gelände bis zur Sohle (Auflast eingerechnet, unter dem Grundwasser mit γ′).',
    'First the active earth pressure after Coulomb, layer by layer, from ground level to the base (surcharge included, with γ′ below the groundwater).',
  ));
  const forces = [];
  // Schichtgrenzen stehen wie eingegeben, gerechnete Grenzen (Ende des Zugs, Wechsel zum Mindesterddruck) gerundet
  const edge = (z, p) => (Math.abs(z - p.part.top) < 1e-9 || Math.abs(z - p.part.bottom) < 1e-9 || Math.abs(z - end.h) < 1e-9 ? length(z, d) : fixed(z, Math.max(2, d)));
  const rows = loads.map((p) => {
    const b = Math.min(p.z1, end.h);
    const pb = p.p0 + ((p.p1 - p.p0) * (b - p.z0)) / (p.z1 - p.z0);
    const force = loadForce(clipLoads([p], 0, end.h));
    forces.push(force);
    return `<tr>${cellHtml(p.min ? `${p.part.nr}, ${escapeHtml(L('Mindest', 'minimum'))}` : p.part.nr, false)}${cellHtml(`${edge(p.z0, p)}\u00a0–\u00a0${edge(b, p)}`)}${cellHtml(finite(p.K) ? fixed(p.K, 3) : '–')}${cellHtml(minus(fixed(p.p0, d)))}${cellHtml(minus(fixed(pb, d)))}${cellHtml(fixed(force, d))}</tr>`;
  });
  body += table([[escapeHtml(L('Schicht', 'Layer')), false], [escapeHtml(L('Tiefe [m]', 'Depth [m]'))], ['K<sub>ah</sub>'], [`e<sub>${escapeHtml(L('oben', 'top'))}</sub> [kN/m²]`], [`e<sub>${escapeHtml(L('unten', 'bottom'))}</sub> [kN/m²]`], ['E<sub>ah</sub> [kN/m]']], rows);
  if (cohesion) {
    body += given(least
      ? tx('Schichten mit Kohäsion: K_ah mal Vertikalspannung minus 2 · c · √K_ah, Zug zählt nicht. In jeder Tiefe gilt mindestens der Mindesterddruck (φ = 40° ohne Kohäsion, Zeilen „Mindest“).',
        'Layers with cohesion: K_ah times the vertical stress minus 2 · c · √K_ah, tension does not count. At every depth at least the minimum earth pressure applies (φ = 40° without cohesion, rows “minimum”).')
      : tx('Schichten mit Kohäsion: K_ah mal Vertikalspannung minus 2 · c · √K_ah, Zug zählt nicht.', 'Layers with cohesion: K_ah times the vertical stress minus 2 · c · √K_ah, tension does not count.'));
  }
  const sum = sumTex(forces, d);
  const shown = fixed(end.E, d);
  body += res(forces.length > 1 && forces.length <= 7 ? `E_{ah} = ${sum.tex} ${relation(sum.calc, shown)} ${underlined(`${shown}${unit('kN/m')}`)}` : `E_{ah} = \\sum E_{ah,i} = ${underlined(`${shown}${unit('kN/m')}`)}`);
  const others = wall.table.filter((t) => t.nr > 0 && !t.last && t.h < end.h - 1e-9);
  if (others.length) {
    const list = others.map((t) => `h = ${length(t.h, d)} m: ${fixed(wall.stages.find((s) => s.nr === t.nr).E, d)} kN/m`).join('; ');
    body += given(tx(`Ebenso für die kleineren Aushubtiefen: ${list}.`, `Likewise for the smaller excavation depths: ${list}.`));
  }
  addStep(ctx, L('Aktiver Erddruck bis zur Sohle', 'Active earth pressure down to the base'), body);
}

function loadStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const end = wall.final;
  const f = plainNum(wall.factor);
  const g = factorText(wall.gammaG);
  const E = stepText(end.E, d);
  const h = length(end.h, d);
  const z1 = length(wall.anchors[0], d);
  const zn = length(wall.anchors[wall.anchors.length - 1], d);
  let body = note(tx(
    'Eine verankerte Wand kann oben nicht ausweichen. Der Erddruck lagert sich darum um: weniger unten, mehr zwischen den Ankern. Statt der Dreiecke setzt man eine einfache Lastfigur mit derselben Summe an, um den Faktor f erhöht (Terzaghi und Peck; FHWA GEC 4).',
    'An anchored wall cannot yield at the top. The earth pressure is therefore redistributed: less at the bottom, more between the anchors. Instead of the triangles a simple load figure with the same total is used, increased by the factor f (Terzaghi and Peck; FHWA GEC 4).',
  ));
  const total = Number(g) * Number(f) * Number(E);
  for (const stage of wall.finals) {
    if (stage.figure === 'rect') {
      body += sk('e', res(`e_R = \\dfrac{\\gamma_G \\cdot f \\cdot E_{ah}}{h} = \\dfrac{${g} \\cdot ${f} \\cdot ${E}}{${h}} ${relation(total / Number(h), fixed(stage.e, d))} ${underlined(`${fixed(stage.e, d)}${unit('kN/m^2')}`)}`));
    } else {
      const base = Number(h) - Number(z1) / 3 - (Number(h) - Number(zn)) / 3;
      const n = wall.anchors.length;
      body += sk('e', res(`e_T = \\dfrac{\\gamma_G \\cdot f \\cdot E_{ah}}{h - \\frac{z_1}{3} - \\frac{h - z_${n}}{3}} = \\dfrac{${g} \\cdot ${f} \\cdot ${E}}{${h} - \\frac{${z1}}{3} - \\frac{${h} - ${zn}}{3}} ${relation(total / base, fixed(stage.e, d))} ${underlined(`${fixed(stage.e, d)}${unit('kN/m^2')}`)}`));
    }
  }
  if (wall.finals.length > 1) {
    body += given(tx('Rechteck e_R von OK Gelände bis zur Sohle. Trapez e_T: Anstieg von 0 bis 2/3 von z_1, Abfall auf 0 über die untersten 2/3 des Felds unter dem letzten Anker. Gerechnet wird mit beiden, der grössere Wert zählt.',
      'Rectangle e_R from ground level to the base. Trapezium e_T: rising from 0 to 2/3 of z_1, falling to 0 over the lowest 2/3 of the span below the last anchor. Both are calculated, the larger value governs.'));
  }
  if (end.w > 1e-9) {
    const zg = length(sheet.gws, d);
    const calc = Number(g) * 10 * (Number(h) - Number(zg));
    body += sk('w', res(`w = \\gamma_G \\cdot \\gamma_w \\cdot (h - z_{\\text{${L('GWS', 'GWL')}}}) = ${hold(`${g} \\cdot 10 \\cdot (${h} - ${zg})`)} ${relation(calc, fixed(end.w, d))} ${underlined(`${fixed(end.w, d)}${unit('kN/m^2')}`)}`));
    body += given(tx('Das Wasser lagert sich nicht um: Dreieck ab dem Grundwasserspiegel, ohne den Faktor f. In der Baugrube ist es bis zur Sohle abgesenkt.',
      'Water is not redistributed: triangle from the groundwater level, without the factor f. Inside the excavation it is lowered to the base.'));
  }
  if (wall.foot === 'zero') body += zeroText(ctx, sheet, end);
  if (ctx.explain) {
    if (wall.foot === 'zero' && end.u > 1e-9) {
      body += why(tx('Warum liegt das Fussauflager nicht in der Sohle?', 'Why is the toe support not at the base?'), [
        tx('Gleich unter der Sohle hält der Boden vor der Wand noch fast nichts: Sein Erdwiderstand beginnt bei null und wächst erst mit der Tiefe. Die Wand gibt dort nach, das unterste Feld ist also länger als bis zur Sohle.',
          'Just below the base the soil in front of the wall resists hardly anything: its passive resistance starts at zero and only grows with depth. The wall yields there, so the lowest span is longer than down to the base.'),
        tx('Ein Auflager in der Sohle rechnet zu kleine Kräfte, wenn der Boden nicht fest ist oder Wasser drückt. Für festen Boden lässt es sich unter „Annahmen der Vorbemessung“ wählen.',
          'A support at the base gives forces that are too small if the soil is not firm or water presses. For firm soil it can be chosen under “Assumptions of the preliminary design”.'),
      ]);
    }
    body += why(tx('Warum zwei Lastfiguren?', 'Why two load figures?'), [
      tx('Die wirkliche Verteilung kennt man nicht genau. Das Rechteck belastet meist den obersten Anker und den Fuss stärker, das Trapez die Lagen dazwischen. Keine der beiden liegt überall auf der sicheren Seite.',
        'The real distribution is not known exactly. The rectangle usually loads the top anchor and the toe more, the trapezium the levels in between. Neither of them is on the safe side everywhere.'),
    ]);
  }
  addStep(ctx, L('Lastfigur im Endzustand', 'Load figure in the final stage'), body);
}

function beamStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  // die Lastfigur, die im Endzustand die grösste Ankerkraft gibt
  const stage = wall.finals.reduce((a, b) => (Math.max(...b.anchors.map((x) => x.A)) > Math.max(...a.anchors.map((x) => x.A)) + 1e-9 ? b : a));
  const active = stage.anchors.filter((a) => !a.slack);
  const arm = active[0].z > 1e-9;
  // Anker, die rechnerisch Druck bekämen, tragen in diesem Zustand nicht mit
  const off = stage.anchors.filter((a) => a.slack).map((a) => a.nr);
  const out = (code) => (!off.length ? '' : code === 'de'
    ? ` Anker ${off.join(' und ')} ${off.length > 1 ? 'bekämen Druck und tragen' : 'bekäme Druck und trägt'} nicht mit; das Feld geht darüber hinweg.`
    : ` ${off.length > 1 ? 'Anchors' : 'Anchor'} ${off.join(' and ')} would be in compression and ${off.length > 1 ? 'do' : 'does'} not carry load; the span passes over it.`);
  let body = note(tx(
    `Die Wand ist ein Balken auf ${active.length + 1} Stützen: ${active.length > 1 ? 'die Anker' : 'der Anker'} und das Fussauflager.${out('de')}${arm ? ' Oben ragt sie als Kragarm über den ersten Anker.' : ''} ${active.length > 1 ? 'Die Stützmomente folgen aus der Dreimomentengleichung: Die Wand hat über keiner Stütze einen Knick.' : 'Die Kräfte folgen direkt aus dem Gleichgewicht.'}`,
    `The wall is a beam on ${active.length + 1} supports: ${active.length > 1 ? 'the anchors' : 'the anchor'} and the toe support.${out('en')}${arm ? ' At the top it cantilevers above the first anchor.' : ''} ${active.length > 1 ? 'The support moments follow from the three-moment equation: the wall has no kink at any support.' : 'The forces follow directly from equilibrium.'}`,
  ));
  if (active.length > 1) {
    body += eq('M_{j-1} \\cdot l_j + 2 \\, M_j \\cdot (l_j + l_{j+1}) + M_{j+1} \\cdot l_{j+1} = -(R_j \\cdot l_j + L_{j+1} \\cdot l_{j+1})');
    body += given(tx('Das Feld j liegt über der Stütze j; R_j und L_j sind seine Belastungsglieder am unteren und am oberen Ende. Am ersten Anker steht das Kragmoment, am Fuss ist das Moment null.',
      'Span j lies above support j; R_j and L_j are its load terms at the lower and upper end. The cantilever moment acts at the first anchor, at the toe the moment is zero.'));
    body += spanTable(ctx, stage, active);
  } else body += oneAnchor(ctx, stage, active[0]);
  const rows = stage.anchors.map((a) => `<tr data-sk="A${a.nr}">${cellHtml(`${escapeHtml(L('Anker', 'Anchor'))} ${a.nr}`, false)}${cellHtml(length(a.z, d))}${cellHtml(a.slack ? '–' : minus(fixed(a.M, d)))}${cellHtml(`<strong>${minus(fixed(a.A, d))}</strong>`)}</tr>`);
  rows.push(`<tr data-sk="B">${cellHtml(escapeHtml(L('Fuss', 'Toe')), false)}${cellHtml(stage.u > 1e-9 ? stepText(stage.zFoot, d) : length(stage.zFoot, d))}${cellHtml(fixed(0, d))}${cellHtml(`<strong>${minus(fixed(stage.B, d))}</strong>`)}</tr>`);
  body += table([[escapeHtml(L('Auflager', 'Support')), false], ['z [m]'], [escapeHtml(L('Stützmoment [kNm/m]', 'Support moment [kNm/m]'))], [escapeHtml(L('Kraft [kN/m]', 'Force [kN/m]'))]], rows);
  const forces = [...stage.anchors.map((a) => a.A), stage.B];
  const sum = sumTex(forces, d);
  const load = fixed(stage.sumLoad, d);
  const water = stage.w > 1e-9;
  body += res(`\\sum A + B = ${sum.tex} ${relation(sum.calc, load)} ${underlined(`${load}${unit('kN/m')}`)}`);
  body += given(tx(`Kontrolle: Das ist die ganze Last aus Erddruck${water ? ' und Wasser' : ''}${stage.u > 1e-9 ? ' bis zum Fussauflager' : ''}.${checkText(stage)}`, `Check: this is the whole load from earth pressure${water ? ' and water' : ''}${stage.u > 1e-9 ? ' down to the toe support' : ''}.${checkText(stage)}`));
  if (active.length < stage.anchors.length) body += given(tx('Ein Anker, der rechnerisch Druck bekäme, trägt nicht mit (Kraft 0).', 'An anchor that would be in compression does not carry load (force 0).'));
  addStep(ctx, L(`Durchlaufträger im Endzustand (${figureName(stage.figure)})`, `Continuous beam in the final stage (${figureName(stage.figure)})`), body);
  sketchLast(ctx, 'wallLoad', data(ctx, sheet, { stage }));
}
// Felder mit Länge und Belastungsgliedern, dazu die Gleichung über jeder inneren Stütze mit Zahlen
// active: die Anker, die mittragen; ein Feld heisst nach der Stütze an seinem unteren Ende
function spanTable(ctx, stage, active) {
  const d = ctx.d;
  const last = stage.anchors.length + 1;
  const name = (nr) => (nr === last ? L('Fuss', 'toe') : `${L('Anker', 'anchor')} ${nr}`);
  const nrs = [...active.map((a) => a.nr), last];
  const spans = stage.beam.spans.map((s, i) => ({ up: nrs[i], nr: nrs[i + 1], l: stepText(s.l, d), R: stepText(s.R / s.l, d), L: stepText(s.L / s.l, d) }));
  const rows = spans.map((s) => `<tr>${cellHtml(s.nr, false)}${cellHtml(escapeHtml(`${name(s.up)} ${L('bis', 'to')} ${name(s.nr)}`), false)}${cellHtml(s.l)}${cellHtml(minus(s.L))}${cellHtml(minus(s.R))}</tr>`);
  let html = table([[escapeHtml(L('Feld j', 'Span j')), false], [escapeHtml(L('von – bis', 'from – to')), false], ['l<sub>j</sub> [m]'], ['L<sub>j</sub> [kNm/m]'], ['R<sub>j</sub> [kNm/m]']], rows);
  for (let i = 0; i < spans.length - 1; i++) {
    const a = spans[i];
    const b = spans[i + 1];
    const right = -(Number(a.R) * Number(a.l) + Number(b.L) * Number(b.l));
    const exact = -(stage.beam.spans[i].R + stage.beam.spans[i + 1].L);
    const from = b.nr === last ? '' : ` + ${b.l} \\, M_{${b.nr}}`;
    html += eq(`${a.l} \\, M_{${a.up}} + 2 \\cdot ${hold(`(${a.l} + ${b.l})`)} \\, M_{${a.nr}}${from} = -${hold(`(${a.R} \\cdot ${a.l} + ${b.L} \\cdot ${b.l})`)} ${relation(right, stepText(exact, d))} ${stepText(exact, d)}${unit('kNm^2/m')}`);
  }
  return html;
}

// Ein Anker: Momente um das Fussauflager geben die Ankerkraft
function oneAnchor(ctx, stage, a) {
  const d = ctx.d;
  const MF = stepText(loadMoment(stage.loads, stage.zFoot), d);
  const zF = stepText(stage.zFoot, d);
  const z1 = length(a.z, d);
  return eq(`A_${a.nr} = \\dfrac{M_F}{z_F - z_${a.nr}} = \\dfrac{${MF}}{${zF} - ${z1}} ${relation(Number(MF) / (Number(zF) - Number(z1)), fixed(a.A, d))} ${fixed(a.A, d)}${unit('kN/m')}`)
    + given(tx('M_F ist das Moment der ganzen Last um das Fussauflager in der Tiefe z_F.', 'M_F is the moment of the whole load about the toe support at the depth z_F.'));
}

// Lastnullpunkt unter der Sohle: Zahlen im Endzustand
function zeroText(ctx, sheet, stage) {
  const d = ctx.d;
  const zF = stepText(stage.zFoot, d);
  if (stage.u <= 1e-9) {
    const first = stage.pressures.ep.passive.parts[0];
    const [why1, why2] = first && first.c > 0 ? ['dank Kohäsion ', 'thanks to cohesion '] : sheet.beam.pSole > 0 ? ['dank der Auflast auf der Sohle ', 'thanks to the surcharge on the base '] : ['', ''];
    return given(tx(`Fussauflager: Der Boden hält ${why1}schon in der Sohle mehr als den Druck von hinten, der Lastnullpunkt liegt dort.`, `Toe support: ${why2}the soil already resists more than the pressure from behind at the base, the point of zero load is there.`));
  }
  const p = (segs) => { const s = segs.find((q) => stage.zFoot > q.z0 - 1e-9 && stage.zFoot <= q.z1 + 1e-9); return s ? s.p0 + ((s.p1 - s.p0) * (stage.zFoot - s.z0)) / (s.z1 - s.z0) : 0; };
  const [ep, ea, w] = [stage.pressures.passive, stage.pressures.active, stage.pressures.water].map((segs) => stepText(p(segs), d));
  const g = factorText(sheet.beam.gammaG);
  const water = stage.w > 1e-9;
  const right = Number(g) * (Number(ea) + (water ? Number(w) : 0));
  const back = stepText(sheet.beam.gammaG * (p(stage.pressures.active) + p(stage.pressures.water)), d);
  // an einer Schichtgrenze springt der Druck: dort sind beide Seiten nicht gleich
  const even = Math.abs(p(stage.pressures.passive) / PASSIVE_FACTOR - sheet.beam.gammaG * (p(stage.pressures.active) + p(stage.pressures.water))) < 1e-6;
  return note(tx(`Unter der Sohle wächst der Erdwiderstand. In der Tiefe z_F = ${zF} m, also u = ${stepText(stage.u, d)} m unter der Sohle, hält er durch ${plainNum(PASSIVE_FACTOR)} geteilt gerade den Druck von hinten: Dort liegt das Fussauflager.`,
    `Below the base the passive resistance grows. At the depth z_F = ${zF} m, i.e. u = ${stepText(stage.u, d)} m below the base, divided by ${plainNum(PASSIVE_FACTOR)} it just holds the pressure from behind: the toe support is there.`))
    + (even ? eq(`\\dfrac{e_{ph}}{${plainNum(PASSIVE_FACTOR)}} = \\dfrac{${ep}}{${plainNum(PASSIVE_FACTOR)}} = \\gamma_G \\cdot ${water ? '(e_{ah} + w)' : 'e_{ah}'} = ${hold(`${g} \\cdot ${water ? `(${ea} + ${w})` : ea}`)} ${relation(right, back)} ${back}${unit('kN/m^2')}`) : '')
    + given(Number.isFinite(stage.skipped)
      ? tx(`Schon in ${stepText(stage.skipped, d)} m Tiefe wäre ein Lastnullpunkt, die feste Lage dort ist aber zu dünn, um die Wand zu halten. Zwischen Sohle und z_F wirkt auf die Wand der Unterschied zwischen dem Druck von hinten und dem Erdwiderstand durch ${plainNum(PASSIVE_FACTOR)}.`,
        `There is a point of zero load already at a depth of ${stepText(stage.skipped, d)} m, but the firm layer there is too thin to hold the wall. Between the base and z_F the difference between the pressure from behind and the passive resistance divided by ${plainNum(PASSIVE_FACTOR)} acts on the wall.`)
      : tx('Zwischen Sohle und z_F wirkt noch der Rest des Drucks von hinten auf die Wand.', 'Between the base and z_F the remaining pressure from behind still acts on the wall.'));
}
const checkText = (stage) => (Math.abs(stage.sumLoad - stage.sumReact) < 1e-6 ? ' ✓' : '');

function stagesStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const n = wall.anchors.length;
  let body = note(tx(
    'Dieselbe Rechnung für jeden Bauzustand. Fett steht der grösste Wert jeder Spalte: Er zählt für diesen Anker bzw. für das Profil.',
    'The same calculation for each construction stage. The largest value of each column is bold: it counts for this anchor and for the section.',
  ));
  const rows = wall.stages.map((stage) => {
    const beam = stage.kind === 'beam';
    const A = Array.from({ length: n }, (_, i) => {
      const a = beam ? stage.anchors[i] : null;
      return cellHtml(a ? strong(minus(fixed(a.A, d)), same(a.A, wall.maxA[i].A)) : '–');
    }).join('');
    return `<tr>${cellHtml(`${stage.nr === 0 ? escapeHtml(L('0 (Voraushub)', '0 (first dig)')) : `${stage.nr}, ${escapeHtml(figureName(stage.figure))}`}`, false)}${cellHtml(length(stage.h, d))}${A}${cellHtml(beam ? minus(fixed(stage.B, d)) : '–')}${cellHtml(strong(minus(fixed(stage.M, d)), same(Math.abs(stage.M), wall.M)))}${cellHtml(fixed(stage.Mz, 2))}</tr>`;
  });
  body += table([[escapeHtml(L('Bauzustand', 'Stage')), false], ['h [m]'], ...wall.anchors.map((_, i) => [`A<sub>${i + 1}</sub>`]), ['B'], [escapeHtml(L('M', 'M'))], [escapeHtml(L('bei z [m]', 'at z [m]'))]], rows);
  body += `<p class="gb-muted gb-table-units">${escapeHtml(L('A und B in kN/m, M in kNm/m; M positiv im Feld (Zug auf der Luftseite), negativ über den Ankern und beim Voraushub (Zug auf der Erdseite)', 'A and B in kN/m, M in kNm/m; M positive in the span (tension on the excavation side), negative at the anchors and for the first excavation (tension on the soil side)'))}</p>`;
  const pre = wall.stages.find((stage) => stage.kind === 'cantilever');
  if (pre) {
    body += given(tx(`Voraushub: Die Wand steht als Kragwand im Boden. Dort wirkt der gewöhnliche Erddruck ohne Umlagerung, dagegen der Erdwiderstand durch ${plainNum(PASSIVE_FACTOR)}. Das grösste Moment liegt dort, wo die Querkraft null ist (${fixed(pre.Mz, 2)} m unter OK Gelände).`,
      `First excavation: the wall stands in the soil as a cantilever. The ordinary earth pressure without redistribution acts on it, resisted by the passive resistance divided by ${plainNum(PASSIVE_FACTOR)}. The largest moment is where the shear force is zero (${fixed(pre.Mz, 2)} m below ground level).`));
  }
  if (ctx.explain && n > 1) {
    body += why(tx('Warum ist ein früherer Zustand oft schlimmer?', 'Why is an earlier stage often worse?'), [
      tx('Vor dem Setzen des nächsten Ankers ist das unterste Feld am längsten: Der letzte Anker und der Fuss tragen allein, was später drei Stützen teilen.',
        'Before the next anchor is installed the lowest span is longest: the last anchor and the toe carry alone what three supports share later.'),
    ]);
  }
  addStep(ctx, L('Alle Bauzustände', 'All construction stages'), body);
}

function resultStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  let body = note(tx('Aus allen Bauzuständen zählt je Ankerlage und für das Moment der grösste Wert.', 'From all construction stages the largest value counts for each anchor level and for the moment.'));
  body += table([[escapeHtml(L('Ankerlage', 'Anchor level')), false], ['z [m]'], [`A<sub>max</sub> [kN/m]`], [escapeHtml(L('aus', 'from')), false]],
    wall.maxA.map((a) => `<tr>${cellHtml(a.nr, false)}${cellHtml(length(a.z, d))}${cellHtml(`<strong>${fixed(a.A, d)}</strong>`)}${cellHtml(escapeHtml(fullName(a.stage)), false)}</tr>`));
  if (wall.maxA.length > 1) body += res(`A_{\\max} = \\max(${wall.maxA.map((a) => fixed(a.A, d)).join(',\\ ')}) = ${underlined(`${fixed(wall.A, d)}${unit('kN/m')}`)}`);
  else body += res(`A_{\\max} = ${underlined(`${fixed(wall.A, d)}${unit('kN/m')}`)}`);
  body += sk('M', res(`M_{\\max} = ${underlined(`${fixed(wall.M, d)}${unit('kNm/m')}`)}`));
  const field = wall.Msigned > 0;
  const [spotDe, spotEn] = wall.Mstage.kind === 'cantilever' ? ['Kragwand', 'cantilever'] : field ? ['im Feld', 'in the span'] : ['über einem Anker', 'at an anchor'];
  body += given(tx(`M_max: ${fullName(wall.Mstage)}, ${spotDe} in ${fixed(wall.Mz, 2)} m Tiefe.`, `M_max: ${fullName(wall.Mstage)}, ${spotEn} at a depth of ${fixed(wall.Mz, 2)} m.`));
  body += given(tx('Die Ankerkräfte sind waagrecht und gelten je Meter Wand. Für einen Anker mal Abstand der Anker, bei geneigten Ankern geteilt durch den Kosinus der Neigung.',
    'The anchor forces are horizontal and per metre of wall. For one anchor multiply by the anchor spacing, for inclined anchors divide by the cosine of the inclination.'));
  if (wall.other) {
    const where = wall.other.foot === 'zero' ? L('im Lastnullpunkt', 'at the point of zero load') : L('in der Sohle', 'at the base');
    body += given(tx(`Zum Vergleich mit dem Fussauflager ${where}: A_max = ${fixed(wall.other.A, d)} kN/m, M_max = ${fixed(wall.other.M, d)} kNm/m.`, `For comparison with the toe support ${where}: A_max = ${fixed(wall.other.A, d)} kN/m, M_max = ${fixed(wall.other.M, d)} kNm/m.`));
  }
  addStep(ctx, L('Massgebende Kräfte und Moment', 'Governing forces and moment'), body);
  sketchLast(ctx, 'wallMoment', data(ctx, sheet));
}

// Einbindetiefe: In welcher Tiefe hält der Boden das Fussauflager des schlimmsten Zustands?
export function footStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const erf = subReq();
  const stage = wall.TreqStage;
  if (!stage) return;
  if (!finite(wall.Treq)) return;
  const title = L('Einbindetiefe für das Fussauflager', 'Embedment depth for the toe support');
  const H = length(sheet.H, d);
  let body = '';
  if (stage.kind === 'cantilever') {
    const t0 = stage.zTurn - stage.h;
    body += note(tx('Am tiefsten muss die Wand für den Voraushub in den Boden: ohne Anker steht sie als Kragwand.', 'The first excavation needs the deepest embedment: without an anchor the wall stands as a cantilever.'));
    body += eq(`t = 1.2 \\cdot t_0 = 1.2 \\cdot ${stepText(t0, d)} ${relation(1.2 * Number(stepText(t0, d)), stepText(stage.Dreq - stage.h, d))} ${stepText(stage.Dreq - stage.h, d)}${unit('m')}`);
    body += given(tx('t_0 ist die Tiefe unter dem Voraushub, in der das Moment wieder null wird; 20 % mehr für die Ersatzkraft am Fuss.', 't_0 is the depth below the first excavation where the moment becomes zero again; 20 % more for the equivalent force at the toe.'));
  } else {
    const s = stage.support;
    const water = stage.w > 1e-9;
    const g = factorText(wall.gammaG);
    const F = plainNum(PASSIVE_FACTOR);
    const zero = wall.foot === 'zero';
    const Ww = `W_{\\text{${L('Wasser', 'water')}}}`;
    const Mw = `M_{\\text{${L('Wasser', 'water')}}}`;
    const what = `${fullName(stage)} (h = ${length(stage.h, d)} m)`;
    const z0 = stepText(s.D0, d);
    const zF = stepText(stage.zFoot, d);
    const B = stepText(s.B, d);
    if (zero) {
      body += note(tx(
        `Das Fussauflager gibt es nur, wenn der Boden darunter es hält. Gesucht ist die Tiefe z_0, um die sich die Fusskraft B, der Druck von hinten und der Erdwiderstand (geteilt durch ${F}) im Gleichgewicht drehen. Massgebend: ${what}.`,
        `The toe support only exists if the soil below holds it. Wanted is the depth z_0 about which the toe force B, the pressure from behind and the passive resistance (divided by ${F}) are in moment equilibrium. Governing: ${what}.`,
      ));
      if (s.B > 1e-9) {
        body += given(tx(`Durch Probieren gefunden: z_0 = ${z0} m unter OK Gelände. Die Momente um diesen Punkt, aus allem unter z_F = ${zF} m:`, `Found by trial: z_0 = ${z0} m below ground level. The moments about this point from everything below z_F = ${zF} m:`));
        const mEp = stepText(s.mEp, d);
        const MR = stepText(s.MR, d);
        const MS = stepText(s.MS, d);
        const arm = Number(z0) - Number(zF);
        const inner = water ? `(${stepText(s.mEa, d)} + ${stepText(s.mW, d)})` : stepText(s.mEa, d);
        const calc = s.arm > 0 ? Number(B) * arm + Number(g) * (Number(stepText(s.mEa, d)) + (water ? Number(stepText(s.mW, d)) : 0)) : NaN;
        body += sk('R', eq(`M_R = \\dfrac{M_{Eph}}{${F}} = \\dfrac{${mEp}}{${F}} ${relation(Number(mEp) / PASSIVE_FACTOR, MR)} ${MR}${unit('kNm/m')}`));
        body += sk('S B', eq(`M_S = B \\cdot (z_0 - z_F) + \\gamma_G \\cdot ${water ? `(M_{Eah} + ${Mw})` : 'M_{Eah}'} = ${hold(`${B} \\cdot (${z0} - ${zF})`)} + ${hold(`${g} \\cdot ${inner}`)} ${relation(calc, MS)} ${MS}${unit('kNm/m')}`));
        body += sk('R S', given(tx(`Kontrolle: M_R = M_S${checkText({ sumLoad: s.MR, sumReact: s.MS })}`, `Check: M_R = M_S${checkText({ sumLoad: s.MR, sumReact: s.MS })}`)));
      } else body += given(tx('In diesem Zustand drückt die Wand am Fuss nicht gegen den Boden (B nicht positiv): Es genügt die Tiefe bis zum Lastnullpunkt, z_0 = z_F.', 'In this stage the wall does not press against the soil at the toe (B not positive): the depth down to the point of zero load is enough, z_0 = z_F.'));
      const t0 = stepText(s.D0 - stage.h, d);
      const tt = stepText(stage.Dreq - stage.h, d);
      body += sk('t', eq(`t_0 = z_0 - h = ${hold(`${z0} - ${length(stage.h, d)}`)} ${relation(Number(z0) - Number(length(stage.h, d)), t0)} ${t0}${unit('m')}`));
      body += sk('t', eq(`t = ${plainNum(TOE_FACTOR)} \\cdot t_0 = ${hold(`${plainNum(TOE_FACTOR)} \\cdot ${t0}`)} ${relation(TOE_FACTOR * Number(t0), tt)} ${tt}${unit('m')}`));
      body += given(tx('20 % mehr für die Ersatzkraft am Wandfuss (vereinfachtes Verfahren nach Blum).', '20 % more for the equivalent force at the wall toe (simplified method after Blum).'));
    } else {
      body += note(tx(
        `Das Fussauflager gibt es nur, wenn der Boden vor der Wand es hält: Der Erdwiderstand unter der Sohle, geteilt durch ${F}, muss die Kraft B und den Druck von hinten aufnehmen. Massgebend: ${what}.`,
        `The toe support only exists if the soil in front of the wall holds it: the passive resistance below the base, divided by ${F}, must take the force B and the pressure from behind. Governing: ${what}.`,
      ));
      body += given(tx(`Durch Probieren gefunden: Gerade im Gleichgewicht ist es in der Tiefe z_0 = ${z0} m unter OK Gelände. Kräfte von der Sohle bis dorthin:`, `Found by trial: equilibrium is just reached at the depth z_0 = ${z0} m below ground level. Forces from the base down to there:`));
      const Ep = stepText(s.Ep, d);
      const R = stepText(s.R, d);
      const S = stepText(s.S, d);
      body += sk('R', eq(`R = \\dfrac{E_{ph}}{${F}} = \\dfrac{${Ep}}{${F}} ${relation(Number(Ep) / PASSIVE_FACTOR, R)} ${R}${unit('kN/m')}`));
      const inner = water ? `(${stepText(s.Ea, d)} + ${stepText(s.W, d)})` : stepText(s.Ea, d);
      const calc = Number(B) + Number(g) * (Number(stepText(s.Ea, d)) + (water ? Number(stepText(s.W, d)) : 0));
      body += sk('S B', eq(`S = B + \\gamma_G \\cdot ${water ? `(E_{ah} + ${Ww})` : 'E_{ah}'} = ${hold(`${B} + ${g} \\cdot ${inner}`)} ${relation(calc, S)} ${S}${unit('kN/m')}`));
      if (s.B > 1e-9) body += sk('R S', given(tx(`Kontrolle: R = S${checkText({ sumLoad: s.R, sumReact: s.S })}`, `Check: R = S${checkText({ sumLoad: s.R, sumReact: s.S })}`)));
    }
  }
  const D = stepText(stage.Dreq, d);
  const T = stepText(wall.Treq, d);
  const Tq = `T_{\\text{${erf}}}`;
  if (wall.Treq <= 0) body += sk('t', res(`${Tq} = ${underlined(`${T}${unit('m')}`)}`));
  else if (stage.kind === 'beam' && wall.foot !== 'zero') body += sk('t', res(`${Tq} = z_0 - H = ${hold(`${D} - ${H}`)} ${relation(Number(D) - Number(H), T)} ${underlined(`${T}${unit('m')}`)}`));
  else if (stage.last) body += sk('t', res(`${Tq} = t = ${underlined(`${T}${unit('m')}`)}`));
  else {
    const h = length(stage.h, d);
    const tt = stepText(stage.Dreq - stage.h, d);
    body += sk('t', res(`${Tq} = h + t - H = ${hold(`${h} + ${tt} - ${H}`)} ${relation(Number(h) + Number(tt) - Number(H), T)} ${underlined(`${T}${unit('m')}`)}`));
  }
  body += given(tx('Mindesttiefe für dieses Gleichgewicht. Geländebruch und tiefe Gleitfuge sind nicht untersucht; sie können mehr verlangen.', 'Minimum depth for this equilibrium. Overall stability and the deep slip surface are not examined; they may require more.'));
  addStep(ctx, title, body);
  sketchLast(ctx, 'wallFoot', data(ctx, sheet, { stage }));
}

// Teil 1: System, Erddruck, Lastfigur, Träger, Bauzustände, massgebende Werte
export function anchoredSteps(ctx, sheet) {
  systemStep(ctx, sheet);
  pressureStep(ctx, sheet);
  loadStep(ctx, sheet);
  beamStep(ctx, sheet);
  stagesStep(ctx, sheet);
  resultStep(ctx, sheet);
}
