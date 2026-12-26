// Lösungsweg der mehrfach verankerten Wand (Ergebnis von anchored-wall.js in sheet.beam): System und Bauzustände, Erddruck,
// Lastfigur, Durchlaufträger im Endzustand, alle Bauzustände, massgebende Werte, Fussauflager. W_erf, Profil,
// hydraulischer Grundbruch und massgebende Tiefe schreibt solution-sheet.js wie bei der Tabelle Kap. 8; es ruft die drei
// Teile hier in seiner Reihenfolge auf. Läuft ohne DOM (Node-Tests: tests-anchored.js).
import { L } from './i18n.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { fixedUp } from './verdict.js';
import { note, given, why, underlined, unit, relation, checkMark, subReq } from '../shared/steps.js';
import { eq, res, finite, tx, sk, hold, plainNum, factorText, stepText, midText, addStep, sumTex, finalTex } from './solution-base.js';
import { sketchLast } from './solution-sketch.js';
import { activeLoads, clipLoads, cohesionActs, loadForce, loadMoment, PASSIVE_FACTOR, TOE_FACTOR, wallKah } from './anchored-wall.js';
import { coulombKph, passiveRatioOf } from './earth-pressure.js';
import './solution-sketch-anchored.js';

// „von – bis“ und „2: A1–A2“ bleiben auf einer Zeile (Klasse rng, css/solution.css)
const cellHtml = (text, num = true) => {
  const cls = [num && 'num', /.–./.test(String(text)) && 'rng'].filter(Boolean).join(' ');
  return `<td${cls ? ` class="${cls}"` : ''}>${text}</td>`;
};
const table = (head, rows, cls = '') => `<div class="gb-table-wrap"><table class="sol-table${cls ? ` ${cls}` : ''}"><thead><tr>${head.map(([text, num = true]) => `<th${num ? ' class="num"' : ''}>${text}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const strong = (text, on) => (on ? `<strong>${text}</strong>` : text);
const minus = (text) => String(text).replace(/^-/, '−');
const figureName = (figure) => (figure === 'trap' ? L('Trapez', 'trapezoid') : L('Rechteck', 'rectangle'));
// ohne Fussauflager (foot 'none') gibt es nur den Endzustand
const alone = (wall) => wall.foot === 'none';
const stageName = (stage) => (stage.free ? L('Endzustand', 'Final stage') : stage.nr === 0 ? L('Voraushub', 'Initial excavation') : `${L('Bauzustand', 'Stage')} ${stage.nr}`);
const fullName = (stage) => (stage.figure ? `${stageName(stage)}, ${figureName(stage.figure)}` : stageName(stage));
const same = (a, b) => finite(a) && finite(b) && Math.abs(a - b) <= 1e-9;
// γ_G ≠ 1: Auf die Wand wirkt γ_G · w; w selbst ist immer der wirkliche Wasserdruck
const factored = (wall) => Math.abs(wall.gammaG - 1) > 1e-9;
const data = (ctx, sheet, more = {}) => ({ sheet, model: ctx.model, decimals: ctx.d, ...more });
// „- 12.3“ oder „+ 12.3“ (Zahl mit Vorzeichen hinter einer anderen)
const signed = (text) => (String(text).startsWith('-') ? ` - ${String(text).slice(1)}` : ` + ${text}`);
// „1, 2 und 4“
const listed = (list, word) => (list.length < 2 ? String(list[0] ?? '') : `${list.slice(0, -1).join(', ')} ${word} ${list[list.length - 1]}`);
// Summe von Kräften mit den Zahlen, mit denen weitergerechnet wird (bei 0 und 1 Stelle mehr Ziffern als das Ergebnis)
const stepSum = (values, d) => {
  if (d >= 2) return sumTex(values, d);
  const texts = values.map((value) => stepText(value, d));
  return { tex: texts[0] + texts.slice(1).map(signed).join(''), calc: texts.reduce((sum, text) => sum + Number(text), 0) };
};
const unrounded = () => tx(' Gerechnet mit ungerundeten Tiefen.', ' Calculated with unrounded depths.');
const top = () => `\\text{${L('oben', 'top')}}`;
const bottom = () => `\\text{${L('unten', 'bottom')}}`;
// Senkrechte Spannung einer Teilschicht in der Tiefe z
const svAt = (part, z) => part.sv + part.gammaEff * (z - part.top);
// Stelle z in einer Liste linearer Drücke
const pressureAt = (segs, z) => { const s = segs.find((q) => z > q.z0 - 1e-9 && z <= q.z1 + 1e-9); return s ? s.p0 + ((s.p1 - s.p0) * (z - s.z0)) / (s.z1 - s.z0) : 0; };
// Druck von hinten in der Tiefe z mit γ_G, und ob der Erdwiderstand durch 1.5 ihn dort gerade aufhebt (an einer Schichtgrenze springt er)
const pushAt = (wall, stage, z) => wall.gammaG * (pressureAt(stage.pressures.active, z) + pressureAt(stage.pressures.water, z));
const evenAt = (wall, stage) => Math.abs(pressureAt(stage.pressures.passive, stage.zFoot) / PASSIVE_FACTOR - pushAt(wall, stage, stage.zFoot)) < 1e-6;

function systemStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  if (alone(wall)) {
    freeSystemStep(ctx, sheet);
    return;
  }
  let body = given(tx('Vorbemessung, keine Ausführungsstatik.', 'Preliminary design, not a detailed design.'));
  body += note(tx(
    'Die Wand wird von oben nach unten gebaut: ausheben, Anker setzen, weiter ausheben. Jeder dieser Zustände ist ein eigenes System und wird für sich gerechnet; am Schluss zählt je Anker und für das Moment der grösste Wert.',
    'The wall is built from top to bottom: excavate, install an anchor, excavate further. Each of these stages is a system of its own and is calculated separately; in the end the largest value counts for each anchor and for the moment.',
  ));
  const depths = wall.anchors.map((z, i) => `z_${i + 1}\u00a0=\u00a0${length(z, d)}\u00a0m`).join(', ');
  body += given(tx(
    `Wandhöhe H = ${length(sheet.H, d)} m, Einbindetiefe T = ${length(sheet.T, d)} m; Anker auf ${depths} unter OK Gelände. Aushub unter die nächste Ankerlage, bevor sie gesetzt ist: Δ = ${length(wall.overdig, d)} m.`,
    `Wall height H = ${length(sheet.H, d)} m, embedment depth T = ${length(sheet.T, d)} m; anchors at ${depths} below ground level. Excavation below the next level Δ = ${length(wall.overdig, d)} m.`,
  ));
  const rows = wall.table.map((t) => {
    const next = wall.anchors[t.nr];
    const how = t.last ? 'H' : next + wall.overdig > sheet.H + 1e-9 ? `H (z<sub>${t.nr + 1}</sub> + Δ ${escapeHtml(L('läge tiefer', 'would be deeper'))})` : `z<sub>${t.nr + 1}</sub> + Δ = ${length(next, d)} + ${length(wall.overdig, d)}`;
    const set = t.nr === 0 ? L('kein Anker', 'no anchor') : t.nr === 1 ? L('Anker 1', 'anchor 1') : L(`Anker 1 bis ${t.nr}`, `anchors 1 to ${t.nr}`);
    return `<tr data-sk="s${t.nr}">${cellHtml(t.nr === 0 ? escapeHtml(L('0 (Voraushub)', '0 (initial excavation)')) : t.nr, false)}${cellHtml(escapeHtml(set), false)}${cellHtml(how, false)}${cellHtml(length(t.h, d))}</tr>`;
  });
  body += table([[escapeHtml(L('Bauzustand', 'Stage')), false], [escapeHtml(L('gesetzt', 'installed')), false], [escapeHtml(L('Aushub', 'excavation')), false], ['h [m]']], rows);
  body += given(tx(
    `Fussauflager: ${wall.foot === 'zero' ? 'gelenkig im Lastnullpunkt unter der Sohle (dort hebt der Erdwiderstand, geteilt durch 1.5, den Druck von hinten auf)' : 'gelenkig in der Aushubsohle'}. Teilsicherheitsbeiwert γ_G = ${factorText(wall.gammaG)}, Faktor der Umlagerung f = ${plainNum(wall.factor)}. Annahme dieser Vorbemessung: Der Erdwiderstand zählt überall geteilt durch 1.5, damit sich die Wand nur wenig bewegt.`,
    `Toe support: ${wall.foot === 'zero' ? 'hinged at the point of zero load below the base (where the passive resistance divided by 1.5 cancels the pressure from behind)' : 'hinged at excavation level'}. Partial factor γ_G = ${factorText(wall.gammaG)}, redistribution factor f = ${plainNum(wall.factor)}. Assumption of this preliminary design: the passive resistance counts divided by 1.5 everywhere, so that the wall moves only a little.`,
  ));
  if (ctx.explain) body += limitsWhy(tx('Sie liefert die Grössenordnung von Ankerkraft, Moment und Einbindetiefe.', 'It gives the order of magnitude of anchor force, moment and embedment.'));
  addStep(ctx, L('System und Bauzustände', 'System and construction stages'), body);
  sketchLast(ctx, 'wallStages', data(ctx, sheet));
}
const limitsWhy = (gives) => why(tx('Was kann diese Vorbemessung nicht?', 'What can this preliminary design not do?'), [
  `${gives} ${tx('Nicht nachgewiesen sind: die Länge und die Tragkraft der Anker, die tiefe Gleitfuge, der Geländebruch, die Verformungen und die Vorspannung.',
    'Not checked are: length and resistance of the anchors, the lower failure plane, overall stability, deformations and prestressing.')}`,
  tx('Für die Ausführung rechnet eine Fachperson mit der Steifigkeit von Wand und Boden (Bettungsmodul oder finite Elemente).',
    'For construction a specialist calculates with the stiffness of wall and soil (subgrade reaction or finite elements).'),
]);

// Ohne Fussauflager: nur der Endzustand, alle Lagen sitzen
function freeSystemStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const depths = wall.anchors.map((z, i) => `z_${i + 1}\u00a0=\u00a0${length(z, d)}\u00a0m`).join(', ');
  const deep = sheet.T > 1e-9;
  let body = given(tx('Vorbemessung, keine Ausführungsstatik.', 'Preliminary design, not a detailed design.'));
  body += note(tx(
    'Gerechnet ist nur der Endzustand: Die Baugrube ist bis zur Sohle ausgehoben, alle Anker sitzen. Die Bauzustände davor, in denen die unteren Lagen noch fehlen, sind nicht nachgewiesen und können grössere Werte geben.',
    'Only the final stage is calculated: the excavation reaches the base and all anchors are installed. The stages before, in which the lower levels are still missing, are not checked and can give larger values.',
  ));
  body += given(tx(`Wandhöhe H = ${length(sheet.H, d)} m, also Aushubtiefe h = H; Anker auf ${depths} unter OK Gelände.`, `Wall height H = ${length(sheet.H, d)} m, so the excavation depth is h = H; anchors at ${depths} below ground level.`));
  body += given(tx(
    `Kein Auflager im Boden: Die Wand hängt nur an den Ankern und ragt unter dem letzten als Kragarm bis zur Sohle.${deep ? ` Die eingegebene Einbindetiefe T = ${length(sheet.T, d)} m zählt dafür nicht.` : ''} Teilsicherheitsbeiwert γ_G = ${factorText(wall.gammaG)}, Faktor der Umlagerung f = ${plainNum(wall.factor)}.`,
    `No support in the ground: the wall is held by the anchors only and cantilevers below the last one down to the base.${deep ? ` The entered embedment depth T = ${length(sheet.T, d)} m does not count for this.` : ''} Partial factor γ_G = ${factorText(wall.gammaG)}, redistribution factor f = ${plainNum(wall.factor)}.`,
  ));
  if (ctx.explain) {
    body += why(tx('Wann passt diese Annahme?', 'When does this assumption fit?'), [
      tx('Im Grabenverbau endet die Wand an der Grabensohle oder steht nur wenig im Boden. Dann darf man dort nicht mit einem Auflager rechnen.',
        'In a braced trench the wall ends at the base or stands only slightly in the ground. Then no support may be assumed there.'),
      tx('Gebaut wird von oben nach unten. Bevor die unterste Lage sitzt, trägt die Lage darüber allein. Mit einem Fussauflager (unter „Annahmen der Vorbemessung“) rechnet die App alle Bauzustände und zeigt, wie viel das ausmacht.',
        'The wall is built from top to bottom. Before the lowest level is installed, the level above carries alone. With a toe support (under “Assumptions of the preliminary design”) the app calculates all construction stages and shows how much this matters.'),
    ]) + limitsWhy(tx('Sie liefert die Grössenordnung von Ankerkraft und Moment.', 'It gives the order of magnitude of anchor force and moment.'));
  }
  addStep(ctx, L('System im Endzustand', 'System in the final stage'), body);
  sketchLast(ctx, 'wallStages', data(ctx, sheet));
}

// Beiwerte je Schicht: Winkel, K_ah hinter und K_ph vor der Wand (Coulomb; bei der Spundwand sind α und β immer 0)
function coefTable(ctx, end) {
  const { model } = ctx;
  const active = end.pressures.ep.active.parts;
  const free = end.free; // ohne Fussauflager braucht es keinen Erdwiderstand
  const own = !free && end.pressures.ep.passive.source !== 'active' && (model.layers || []).some((layer) => layer.side === 'passive');
  const once = (parts) => parts.filter((p, i) => parts.findIndex((q) => q.nr === p.nr) === i);
  const cohesion = [...active, ...(free ? [] : end.pressures.ep.passive.parts)].some((p) => p.c > 0);
  const angle = (value) => `${plainNum(Math.round(value * 100) / 100)}°`;
  const ratio = passiveRatioOf(model);
  const row = (p, front) => `<tr>${cellHtml(front ? `${p.nr}, ${escapeHtml(L('vor der Wand', 'in front'))}` : p.nr, false)}${cellHtml(plainNum(p.gamma))}${cellHtml(angle(p.phi))}${cohesion ? cellHtml(plainNum(p.c)) : ''}${cellHtml(front ? '–' : angle(p.delta))}${free ? '' : cellHtml(angle(p.phi * ratio))}${cellHtml(front ? '–' : fixed(p.K, 3))}${free ? '' : cellHtml(fixed(front ? p.K : coulombKph({ phi: p.phi, deltaRatio: ratio }), 3))}</tr>`;
  const rows = [...once(active).map((p) => row(p, false)), ...(own ? once(end.pressures.ep.passive.parts).map((p) => row(p, true)) : [])];
  return table([[escapeHtml(L('Schicht', 'Layer')), false], ['γ [kN/m³]'], ['φ'], ...(cohesion ? [['c [kN/m²]']] : []), ['δ'], ...(free ? [] : [['δ<sub>p</sub>*']]), ['K<sub>ah</sub>'], ...(free ? [] : [['K<sub>ph</sub>']])], rows);
}

function pressureStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const end = wall.final;
  const loads = activeLoads(end.pressures.ep).filter((p) => p.z0 < end.h - 1e-9);
  const least = loads.some((p) => p.min);
  // Kohäsion hinter der Wand, auch erst unter der Sohle (Druck in z_F, Bauzustände), und vor der Wand (Rechenprüfung 26.12.2026)
  const cohesion = end.pressures.ep.active.parts.some((p) => p.c > 0);
  const sticky = !alone(wall) && wall.stages.some((s) => cohesionActs(s, 'passive', sheet.H));
  const { model } = ctx;
  const wet = finite(sheet.gws) && end.pressures.ep.active.parts.some((p) => p.wet);
  let body = note(tx(
    'Zuerst der aktive Erddruck nach Coulomb, Schicht für Schicht, von OK Gelände bis zur Sohle. Er liefert die Kraft E_ah für die Lastfigur.',
    'First the active earth pressure according to Coulomb, layer by layer, from ground level to the base. It provides the force E_ah for the pressure diagram.',
  ));
  const water = wet ? [`, Grundwasser z_GWS = ${length(sheet.gws, d)} m, darunter γ′ = γ − γ_w mit γ_w = 10 kN/m³`, `, groundwater z_GWL = ${length(sheet.gws, d)} m, below it γ′ = γ − γ_w with γ_w = 10 kN/m³`] : ['', ''];
  const front = passiveRatioOf(model) > 0 ? 'φ/3' : '0';
  const sole = !alone(wall) && wall.pSole > 0 ? [`, Auflast auf der Sohle ${plainNum(wall.pSole)} kN/m² (zählt nur im Endzustand)`, `, surcharge on the base ${plainNum(wall.pSole)} kN/m² (counts in the final stage only)`] : ['', ''];
  const own = front === '0' || alone(wall) ? ['', ''] : [' (Annahme)', ' (assumption)'];
  body += given(tx(`Auflast q = ${plainNum(model.q || 0)} kN/m²${sole[0]}${water[0]}. Wandreibung δ = ${String(model.delta) === '0' ? '0' : `${model.delta} · φ`} hinter der Wand${alone(wall) ? '.' : `, δ_p* = ${front} davor${own[0]}.`}${front === '0' && !alone(wall) ? ' Eine glatte Wand hat auch vorne keine Reibung.' : ''}`,
    `Surcharge q = ${plainNum(model.q || 0)} kN/m²${sole[1]}${water[1]}. Wall friction δ = ${String(model.delta) === '0' ? '0' : `${model.delta} · φ`} behind the wall${alone(wall) ? '.' : `, δ_p* = ${front} in front${own[1]}.`}${front === '0' && !alone(wall) ? ' A smooth wall has no friction in front either.' : ''}`));
  body += eq('K_{ah} = \\dfrac{\\cos^{2}\\varphi}{\\left(1 + \\sqrt{\\dfrac{\\sin(\\varphi + \\delta) \\cdot \\sin\\varphi}{\\cos\\delta}}\\right)^{2}}');
  if (!alone(wall)) body += eq('K_{ph} = \\dfrac{\\cos^{2}\\varphi}{\\left(1 - \\sqrt{\\dfrac{\\sin(\\varphi + \\delta_{p}^{*}) \\cdot \\sin\\varphi}{\\cos\\delta_{p}^{*}}}\\right)^{2}}');
  body += coefTable(ctx, end);
  body += given(tx('Gerechnet wird mit den gezeigten, auf drei Stellen gerundeten Beiwerten.', 'The calculation uses the coefficients as shown, rounded to three decimals.'));
  const forces = [];
  // Schichtgrenzen stehen wie eingegeben (der Wechsel vom Mindesterddruck auf drei Stellen), das Ende des Zugs gerundet
  const edge = (z, p) => (Math.abs(z - p.part.top) < 1e-9 || Math.abs(z - p.part.bottom) < 1e-9 || Math.abs(z - end.h) < 1e-9 ? length(z, d) : fixed(z, Math.max(2, d)));
  const rows = loads.map((p) => {
    const b = Math.min(p.z1, end.h);
    const pb = p.p0 + ((p.p1 - p.p0) * (b - p.z0)) / (p.z1 - p.z0);
    const force = loadForce(clipLoads([p], 0, end.h));
    forces.push(force);
    return `<tr>${cellHtml(p.min ? `${p.part.nr}, ${escapeHtml(L('Mindest', 'minimum'))}` : p.part.nr, false)}${cellHtml(`${edge(p.z0, p)}\u00a0–\u00a0${edge(b, p)}`)}${cellHtml(fixed(svAt(p.part, p.z0), d))}${cellHtml(fixed(svAt(p.part, b), d))}${cellHtml(finite(p.K) ? fixed(p.K, 3) : '–')}${cellHtml(minus(fixed(p.p0, d)))}${cellHtml(minus(fixed(pb, d)))}${cellHtml(fixed(force, d))}</tr>`;
  });
  body += table([[escapeHtml(L('Schicht', 'Layer')), false], [escapeHtml(L('Tiefe [m]', 'Depth [m]'))], [`σ<sub>v,${escapeHtml(L('oben', 'top'))}</sub> [kN/m²]`], [`σ<sub>v,${escapeHtml(L('unten', 'bottom'))}</sub> [kN/m²]`], ['K<sub>ah</sub>'], [`e<sub>${escapeHtml(L('oben', 'top'))}</sub> [kN/m²]`], [`e<sub>${escapeHtml(L('unten', 'bottom'))}</sub> [kN/m²]`], ['E<sub>ah,i</sub> [kN/m]']], rows);
  // Musterzeile: die erste Zeile mit eigenem Beiwert, von oben nach unten gerechnet
  const p = loads.find((q) => !q.min) || loads[0];
  if (p) {
    const b = Math.min(p.z1, end.h);
    const [za, zb] = [edge(p.z0, p), edge(b, p)];
    const [s0, s1] = [fixed(svAt(p.part, p.z0), d), fixed(svAt(p.part, b), d)];
    const pb = p.p0 + ((p.p1 - p.p0) * (b - p.z0)) / (p.z1 - p.z0);
    const [e0, e1] = [fixed(p.p0, d), fixed(pb, d)];
    const K = fixed(p.K, 3);
    const c = !p.min && p.part.c > 0 ? plainNum(p.part.c) : '';
    const g = plainNum(p.part.gammaEff);
    const dz = Number(zb) - Number(za);
    const [t0, b0] = [top(), bottom()];
    // eine Grenze der Zeile ist der Wechsel zum Mindesterddruck: Er ist erst weiter unten vorgerechnet
    const cuts = end.pressures.ep.active.parts.filter((q) => q.cutBelow === 'min').map((q) => q.bottom);
    const turnAt = cuts.some((z) => Math.abs(z - b) < 1e-9) ? zb : cuts.some((z) => Math.abs(z - p.z0) < 1e-9) ? za : '';
    body += given(tx(`So entsteht jede Zeile, hier Schicht ${p.part.nr}, ${za} – ${zb} m${turnAt ? ` (bei ${turnAt} m wechselt der massgebende Druck, gerechnet weiter unten)` : ''}:`, `Every row is obtained like this, here layer ${p.part.nr}, ${za} – ${zb} m${turnAt ? ` (at ${turnAt} m the governing pressure changes, calculated below)` : ''}:`));
    body += eq(`\\sigma_{v,${b0}} = \\sigma_{v,${t0}} + ${p.part.wet ? "\\gamma'" : '\\gamma'} \\cdot ${hold(`(z_{${b0}} - z_{${t0}})`)} = ${hold(`${s0} + ${g} \\cdot (${zb} - ${za})`)} ${relation(Number(s0) + Number(g) * dz, s1)} ${s1}${unit('kN/m^2')}`);
    body += eq(`e_{${b0}} = K_{ah} \\cdot \\sigma_{v,${b0}}${c ? ' - 2 \\cdot c \\cdot \\sqrt{K_{ah}}' : ''} = ${hold(`${K} \\cdot ${s1}${c ? ` - 2 \\cdot ${c} \\cdot \\sqrt{${K}}` : ''}`)} ${relation(Number(K) * Number(s1) - (c ? 2 * Number(c) * Math.sqrt(Number(K)) : 0), e1)} ${e1}${unit('kN/m^2')}`);
    body += eq(`E_{ah,${loads.indexOf(p) + 1}} = \\dfrac{e_{${t0}} + e_{${b0}}}{2} \\cdot ${hold(`(z_{${b0}} - z_{${t0}})`)} = \\dfrac{${e0} + ${e1}}{2} \\cdot ${hold(`(${zb} - ${za})`)} ${relation(((Number(e0) + Number(e1)) / 2) * dz, fixed(forces[loads.indexOf(p)], d))} ${fixed(forces[loads.indexOf(p)], d)}${unit('kN/m')}`);
  }
  if (cohesion) {
    const Kmin = (loads.find((p) => p.part.c > 0 && finite(p.part.Kmin)) || { part: {} }).part.Kmin;
    const least40 = [` Der Mindesterddruck (φ = 40° ohne Kohäsion${finite(Kmin) ? `, K_ah = ${fixed(Kmin, 3)}` : ''})`, ` The minimum earth pressure (φ = 40° without cohesion${finite(Kmin) ? `, K_ah = ${fixed(Kmin, 3)}` : ''})`];
    body += given(least
      ? tx('Schichten mit Kohäsion: K_ah mal senkrechte Spannung minus 2 · c · √K_ah, Zug zählt nicht. In jeder Tiefe gilt mindestens der Mindesterddruck (φ = 40° ohne Kohäsion, Zeilen „Mindest“).',
        'Layers with cohesion: K_ah times the vertical stress minus 2 · c · √K_ah, tension does not count. At every depth at least the minimum earth pressure applies (φ = 40° without cohesion, rows “minimum”).')
      : tx('Schichten mit Kohäsion: K_ah mal senkrechte Spannung minus 2 · c · √K_ah, Zug zählt nicht.', 'Layers with cohesion: K_ah times the vertical stress minus 2 · c · √K_ah, tension does not count.')
        + (model.minPressure && loads.some((p) => p.part.c > 0) ? tx(`${least40[0]} ist in den Schichten mit Kohäsion bis zur Sohle überall kleiner.`, `${least40[1]} is smaller everywhere in the layers with cohesion down to the base.`) : ''));
    // Ohne Mindesterddruck beginnt der Druck erst unter der Zugzone: woher die Tiefe der ersten Zeile kommt (Rechenprüfung 26.12.2026)
    const start = loads.find((q) => !q.min && q.part.c > 0 && q.z0 > q.part.top + 1e-6 && q.p0 < 1e-6);
    if (start) {
      const { part } = start;
      const [K, s0, s1] = [fixed(part.K, 3), fixed(part.sv, 3), fixed(svAt(part, start.z0), 3)];
      const [g, za, zb] = [plainNum(part.gammaEff), length(part.top, d), edge(start.z0, start)];
      body += given(tx(`Schicht ${part.nr} beginnt in der Tabelle erst bei ${zb} m: Darüber hält die Kohäsion den Boden allein. Der Druck beginnt dort, wo K_ah · σ_v = 2 · c · √K_ah ist:`, `Layer ${part.nr} only starts at ${zb} m in the table: above that the cohesion holds the soil on its own. The pressure starts where K_ah · σ_v = 2 · c · √K_ah:`));
      body += eq(`\\sigma_{v} = \\dfrac{2 \\cdot c}{\\sqrt{K_{ah}}} = \\dfrac{2 \\cdot ${plainNum(part.c)}}{\\sqrt{${K}}} ${relation((2 * part.c) / Math.sqrt(Number(K)), s1)} ${s1}${unit('kN/m^2')}`);
      body += eq(`z = z_{${top()}} + \\dfrac{\\sigma_{v} - \\sigma_{v,${top()}}}{${part.wet ? "\\gamma'" : '\\gamma'}} = ${za} + \\dfrac{${s1} - ${s0}}{${g}} ${relation(Number(za) + (Number(s1) - Number(s0)) / Number(g), zb)} ${zb}${unit('m')}`);
    }
    // Tiefe des Wechsels zwischen den Zeilen, an der ersten Schicht mit einem Wechsel vorgerechnet
    const turn = end.pressures.ep.active.parts.find((q) => q.cutBelow === 'min' && q.bottom < end.h - 1e-9);
    // Herkunft von K_ah,min: beim Wechsel, sonst als eigener Satz
    const minFrom = (part) => {
      const tilt = Number(part.deltaRatio) > 1e-9 ? ` = δ/φ · 40° = ${fixed(part.deltaRatio * 40, 2)}°` : ' = 0°';
      const Km = fixed(part.Kmin, 3);
      return [`K_ah,min = ${Km} folgt aus der Formel für K_ah mit φ_min = 40° und δ_min${tilt}`, `K_ah,min = ${Km} follows from the formula for K_ah with φ_min = 40° and δ_min${tilt}`];
    };
    const only = turn ? null : loads.find((p) => p.min);
    if (only) {
      const from = minFrom(only.part);
      body += given(tx(`${from[0]}.`, `${from[1]}.`));
    }
    if (turn) {
      const [K, Km, s0, s1] = [fixed(turn.K, 3), fixed(turn.Kmin, 3), fixed(turn.sv, 3), fixed(svAt(turn, turn.bottom), 3)];
      const [g, za, zb] = [plainNum(turn.gammaEff), length(turn.top, d), length(turn.bottom, d)];
      const low = '\\text{min}';
      const from = minFrom(turn);
      body += given(tx(`Der Wechsel liegt dort, wo beide Drücke gleich gross sind, hier in Schicht ${turn.nr}. ${from[0]}:`, `The change lies where both pressures are equal, here in layer ${turn.nr}. ${from[1]}:`));
      body += eq(`\\sigma_{v} = \\dfrac{2 \\cdot c \\cdot \\sqrt{K_{ah}}}{K_{ah} - K_{ah,${low}}} = \\dfrac{2 \\cdot ${plainNum(turn.c)} \\cdot \\sqrt{${K}}}{${K} - ${Km}} ${relation((2 * turn.c * Math.sqrt(Number(K))) / (Number(K) - Number(Km)), s1)} ${s1}${unit('kN/m^2')}`);
      body += eq(`z = z_{${top()}} + \\dfrac{\\sigma_{v} - \\sigma_{v,${top()}}}{${turn.wet ? "\\gamma'" : '\\gamma'}} = ${za} + \\dfrac{${s1} - ${s0}}{${g}} ${relation(Number(za) + (Number(s1) - Number(s0)) / Number(g), zb)} ${zb}${unit('m')}`);
    }
  }
  // über φ = 40° springt der Druck, sobald c > 0 ist: sagen, warum (Entscheid des Nutzers 26.12.2026: Rechnung lassen, ein Satz dazu)
  const jumps = model.minPressure ? end.pressures.ep.active.parts.filter((q) => q.c > 0 && q.top < end.h - 1e-9 && wallKah(model, q.phi) < wallKah(model, 40)) : [];
  for (const nr of new Set(jumps.map((q) => q.nr))) {
    const { phi } = jumps.find((q) => q.nr === nr);
    const [K40, K] = [fixed(wallKah(model, 40), 3), fixed(wallKah(model, phi), 3)];
    body += given(tx(`Schicht ${nr}: φ = ${plainNum(phi)}° liegt über 40°. Darum ist der Mindesterddruck (K_ah = ${K40}) hier grösser als der Druck ganz ohne Kohäsion (K_ah = ${K}). Er gilt nur in Schichten mit Kohäsion: Schon mit wenig Kohäsion springt der Erddruck nach oben, statt zu sinken. Das liegt auf der sicheren Seite.`,
      `Layer ${nr}: φ = ${plainNum(phi)}° is above 40°. That is why the minimum earth pressure (K_ah = ${K40}) is larger here than the pressure without any cohesion (K_ah = ${K}). It only applies in layers with cohesion: even a little cohesion makes the earth pressure jump up instead of falling. This is on the safe side.`));
  }
  if (sticky) body += given(tx('Vor der Wand hilft die Kohäsion: e_ph = K_ph · σ_v + 2 · c · √K_ph.', 'In front of the wall cohesion helps: e_ph = K_ph · σ_v + 2 · c · √K_ph.'));
  const sum = sumTex(forces, d);
  const shown = fixed(end.E, d);
  body += res(forces.length > 1 && forces.length <= 7 ? `E_{ah} = ${sum.tex} ${relation(sum.calc, shown)} ${underlined(`${shown}${unit('kN/m')}`)}` : `E_{ah} = \\sum E_{ah,i} = ${underlined(`${shown}${unit('kN/m')}`)}`);
  const others = wall.table.filter((t) => t.nr > 0 && !t.last && t.h < end.h - 1e-9);
  if (others.length) {
    const list = others.map((t) => `h = ${length(t.h, d)} m: ${fixed(wall.stages.find((s) => s.nr === t.nr).E, d)} kN/m`).join('; ');
    body += given(tx(`Ebenso für die kleineren Aushubtiefen, die Tabelle nur bis h gezählt: ${list}.`, `Likewise for the smaller excavation depths, with the table counted down to h only: ${list}.`));
  }
  if (ctx.explain) {
    body += why(tx('Warum zuerst der aktive Erddruck?', 'Why the active earth pressure first?'), [
      tx('Er ist der kleinste Druck, den der Boden auf eine Wand ausübt, die etwas nachgibt. Seine Summe lässt sich sicher berechnen. Wie sich diese Kraft bei einer verankerten Wand verteilt, legt erst die Lastfigur im nächsten Schritt fest.',
        'It is the smallest pressure the soil exerts on a wall that yields a little. Its total can be calculated reliably. How this force is distributed on an anchored wall is only set by the pressure diagram in the next step.'),
    ]);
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
  const one = wall.anchors.length === 1;
  let body = note(tx(
    'Eine verankerte Wand kann oben nicht ausweichen. Der Erddruck lagert sich darum um: weniger unten, mehr ' + (one ? 'auf der Höhe des Ankers' : 'zwischen den Ankern') + '. Statt der Dreiecke setzt man eine einfache Lastfigur an. Ihre Summe ist f-mal die aktive Erddruckkraft E_ah (Terzaghi und Peck; FHWA GEC 4).',
    'An anchored wall cannot yield at the top. The earth pressure is therefore redistributed: less at the bottom, more ' + (one ? 'at the level of the anchor' : 'between the anchors') + '. Instead of the triangles a simple apparent earth pressure diagram is used. Its total is f times the active earth pressure force E_ah (Terzaghi and Peck; FHWA GEC 4).',
  ));
  const total = Number(g) * Number(f) * Number(E);
  for (const stage of wall.finals) {
    const e = stepText(stage.e, d); // damit rechnet der nächste Schritt weiter
    if (stage.figure === 'rect') {
      body += sk('e', res(`e_R = \\dfrac{\\gamma_G \\cdot f \\cdot E_{ah}}{h} = \\dfrac{${g} \\cdot ${f} \\cdot ${E}}{${h}} ${relation(total / Number(h), e)} ${underlined(`${e}${unit('kN/m^2')}`)}`));
    } else {
      const base = Number(h) - Number(z1) / 3 - (Number(h) - Number(zn)) / 3;
      const n = wall.anchors.length;
      body += sk('e', res(`e_T = \\dfrac{\\gamma_G \\cdot f \\cdot E_{ah}}{h - \\frac{z_1}{3} - \\frac{h - z_${n}}{3}} = \\dfrac{${g} \\cdot ${f} \\cdot ${E}}{${h} - \\frac{${z1}}{3} - \\frac{${h} - ${zn}}{3}} ${relation(total / base, e)} ${underlined(`${e}${unit('kN/m^2')}`)}`));
    }
  }
  // Form der Figuren, auch wenn nur eine gewählt ist; das Trapez fällt bis zur Sohle, nicht bis zum Fussauflager
  const [rect, trap] = ['rect', 'trap'].map((name) => wall.finals.find((stage) => stage.figure === name));
  const rise = wall.anchors[0] > 1e-9;
  const shape = [
    [rect && 'Rechteck e_R: gleich gross von OK Gelände bis zur Sohle.', trap && `Trapez e_T: ${rise ? 'Anstieg von 0 bis 2/3 von z_1, ' : ''}Abfall auf 0 über die untersten 2/3 der Höhe zwischen dem letzten Anker und der Sohle, ${rise ? 'dazwischen' : 'darüber'} gleich gross.`,
      rect && trap && 'Gerechnet wird mit beiden, der grössere Wert zählt.', trap && trap.slack.length && `z_1 und z_${wall.anchors.length} sind die oberste und die unterste Lage, auch wenn ein Anker rechnerisch nicht mitträgt.`],
    [rect && 'Rectangle e_R: constant from ground level to the base.', trap && `Trapezoid e_T: ${rise ? 'rising from 0 to 2/3 of z_1, ' : ''}falling to 0 over the lowest 2/3 of the height between the last anchor and the base, constant ${rise ? 'in between' : 'above that'}.`,
      rect && trap && 'Both are calculated, the larger value governs.', trap && trap.slack.length && `z_1 and z_${wall.anchors.length} are the top and the bottom level, even if an anchor does not carry load by calculation.`],
  ].map((list) => list.filter(Boolean).join(' '));
  body += given(tx(shape[0], shape[1]));
  if (end.w > 1e-9) {
    const zg = length(sheet.gws, d);
    const calc = 10 * (Number(h) - Number(zg));
    const shown = fixed(end.pressures.w, d);
    body += sk('w', res(`w = \\gamma_w \\cdot (h - z_{\\text{${L('GWS', 'GWL')}}}) = ${hold(`10 \\cdot (${h} - ${zg})`)} ${relation(calc, shown)} ${underlined(`${shown}${unit('kN/m^2')}`)}`));
    if (factored(wall)) body += sk('w', eq(`\\gamma_G \\cdot w = ${hold(`${g} \\cdot ${shown}`)} ${relation(Number(g) * Number(shown), fixed(end.w, d))} ${fixed(end.w, d)}${unit('kN/m^2')}`));
    body += given(tx('Das Wasser lagert sich nicht um: Dreieck ab dem Grundwasserspiegel, ohne den Faktor f. In der Baugrube ist es bis zur Sohle abgesenkt' + (alone(wall) ? '. Der Druck unter der Sohle ist nicht angesetzt.' : '; unter der Sohle bleibt w gleich gross.'),
      'Water is not redistributed: triangle from the groundwater level, without the factor f. Inside the excavation it is lowered to the base' + (alone(wall) ? '. The pressure below the base is not included.' : '; below the base w stays the same.')));
  }
  if (wall.foot === 'zero') body += zeroText(ctx, sheet, end);
  if (ctx.explain) {
    if (wall.foot === 'zero' && end.u > 1e-9) {
      body += why(tx('Warum liegt das Fussauflager nicht in der Sohle?', 'Why is the toe support not at the base?'), [
        tx('Gleich unter der Sohle hält der Boden vor der Wand noch weniger, als von hinten drückt: Sein Erdwiderstand wächst erst mit der Tiefe. Die Wand gibt dort nach, das unterste Feld ist also länger als bis zur Sohle.',
          'Just below the base the soil in front of the wall resists less than what presses from behind: its passive resistance only grows with depth. The wall yields there, so the lowest span is longer than down to the base.'),
        tx('Ein Auflager in der Sohle rechnet zu kleine Kräfte, wenn der Boden nicht fest ist oder Wasser drückt. Für festen Boden lässt es sich unter „Annahmen der Vorbemessung“ wählen.',
          'A support at the base gives forces that are too small if the soil is not firm or water presses. For firm soil it can be chosen under “Assumptions of the preliminary design”.'),
      ]);
    }
    body += why(tx('Warum zwei Lastfiguren?', 'Why two pressure diagrams?'), [
      tx('Die wirkliche Verteilung kennt man nicht genau. ' + (alone(wall) ? 'Das Rechteck belastet den oberen und den unteren Rand der Wand stärker, das Trapez die Mitte.' : one ? 'Das Rechteck belastet meist den Fuss stärker, das Trapez den Anker.' : 'Das Rechteck belastet meist den obersten Anker und den Fuss stärker, das Trapez die Lagen dazwischen.') + ' Keine der beiden liegt überall auf der sicheren Seite.',
        'The real distribution is not known exactly. ' + (alone(wall) ? 'The rectangle loads the upper and the lower edge of the wall more, the trapezoid the middle.' : one ? 'The rectangle usually loads the toe more, the trapezoid the anchor.' : 'The rectangle usually loads the top anchor and the toe more, the trapezoid the levels in between.') + ' Neither of them is on the safe side everywhere.'),
    ]);
  }
  addStep(ctx, L('Lastfigur im Endzustand', 'Apparent earth pressure diagram in the final stage'), body);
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
  const push = finite(stage.push) && stage.push < -0.005 ? ` (${minus(stepText(stage.push, d))} kN/m${L(', wenn alle mittrügen', ' if all of them carried load')})` : ''; // Kraft, wenn er mittrüge
  const first = off.includes(1) ? [' tragenden', ' carrying load'] : ['', ''];
  const free = stage.free;
  const statics = active.length + (free ? 0 : 1) > 2; // mehr als zwei Stützen: Dreimomentengleichung
  const low = active[active.length - 1];
  let body = note(free ? tx(
    `Die Wand ist ein Balken auf ${active.length} Stützen, den Ankern. ${arm ? 'Oben und unten ragt die Wand als Kragarm über die Stützen hinaus.' : 'Unten ragt die Wand als Kragarm über den letzten Anker hinaus.'} ${statics ? 'Die Stützmomente dazwischen folgen aus der Dreimomentengleichung: Die Wand hat über keiner Stütze einen Knick.' : 'Die Kräfte folgen direkt aus dem Gleichgewicht.'}`,
    `The wall is a beam on ${active.length} supports, the anchors. ${arm ? 'The wall cantilevers beyond the supports at the top and at the bottom.' : 'At the bottom the wall cantilevers beyond the last anchor.'} ${statics ? 'The support moments in between follow from the three-moment equation: the wall has no kink at any support.' : 'The forces follow directly from equilibrium.'}`,
  ) : tx(
    `Die Wand ist ein Balken auf ${active.length + 1} Stützen: ${active.length > 1 ? 'die Anker' : 'der Anker'} und das Fussauflager.${arm ? ` Oben ragt die Wand als Kragarm über den ersten${first[0]} Anker hinaus.` : ''} ${active.length > 1 ? 'Die Stützmomente folgen aus der Dreimomentengleichung: Die Wand hat über keiner Stütze einen Knick.' : 'Die Kräfte folgen direkt aus dem Gleichgewicht.'}`,
    `The wall is a beam on ${active.length + 1} supports: ${active.length > 1 ? 'the anchors' : 'the anchor'} and the toe support.${arm ? ` At the top it cantilevers above the first anchor${first[1]}.` : ''} ${active.length > 1 ? 'The support moments follow from the three-moment equation: the wall has no kink at any support.' : 'The forces follow directly from equilibrium.'}`,
  ));
  if (wall.finals.length > 1) {
    const other = wall.finals.find((s) => s !== stage).figure;
    body += given(tx(`Gezeigt ist das ${figureName(stage.figure)}: Es führt im Endzustand zur grössten Ankerkraft. Mit dem ${figureName(other)} geht es gleich, die Ergebnisse stehen im nächsten Schritt.`,
      `The ${figureName(stage.figure).toLowerCase()} is shown: it leads to the largest anchor force in the final stage. The ${figureName(other).toLowerCase()} works the same way, its results are in the next step.`));
  }
  // vor der Tabelle der Last und der Felder und in jeder Stufe: Sonst fehlt dort ohne Grund ein Anker (Rechenprüfung 26.12.2026)
  if (off.length) {
    // über dem ersten (ohne Fussauflager auch unter dem letzten) tragenden Anker geht der Kragarm über ihn hinweg, sonst das Feld
    const gone = stage.anchors.filter((a) => a.slack);
    const arms = [gone.some((a) => a.z < active[0].z), free && gone.some((a) => a.z > low.z)].filter(Boolean).length;
    const spans = new Set(gone.filter((a) => a.z > active[0].z && !(free && a.z > low.z)).map((a) => active.filter((b) => b.z < a.z).length)).size;
    const name = (one, many, count) => (count ? [count > 1 ? many : one] : []);
    const several = arms + spans > 1;
    const over = [
      `${arms && spans ? '' : several ? 'die ' : arms ? 'der ' : 'das '}${[...name('Kragarm', 'Kragarme', arms), ...name('Feld', 'Felder', spans)].join(' und ')} ${several ? 'gehen' : 'geht'}`,
      `${[...name('the cantilever', 'the cantilevers', arms), ...name('the span', 'the spans', spans)].join(' and ')} ${several ? 'pass' : 'passes'}`,
    ];
    body += given(tx(`Anker ${listed(off, 'und')} ${off.length > 1 ? 'bekämen Druck und tragen' : `bekäme Druck${push} und trägt`} nicht mit; ${over[0]} darüber hinweg. Ein Anker kann nur ziehen, seine Kraft ist hier 0.`,
      `${off.length > 1 ? 'Anchors' : 'Anchor'} ${listed(off, 'and')} would be in compression${push} and ${off.length > 1 ? 'do' : 'does'} not carry load; ${over[1]} over ${off.length > 1 ? 'them' : 'it'}. An anchor can only pull, its force is 0 here.`));
  }
  body += free && !statics ? turnTable(ctx, wall, stage, active[0]) : loadTable(ctx, wall, stage, statics ? null : stage.zFoot);
  body += armText(ctx, stage, active[0]);
  if (free) body += lowArmText(ctx, wall, stage, low);
  if (statics) {
    body += eq('M_{j-1} \\cdot l_j + 2 \\, M_j \\cdot (l_j + l_{j+1}) + M_{j+1} \\cdot l_{j+1} = -(R_j \\cdot l_j + L_{j+1} \\cdot l_{j+1})');
    body += given(free ? tx(`Das Feld j liegt über der Stütze j${arm ? `; Feld ${active[0].nr} ist der obere Kragarm` : ''}. R_j und L_j sind die Belastungsglieder des Felds j am unteren und am oberen Ende. ${arm ? `Die Kragmomente M_${active[0].nr} und M_${low.nr} sind` : `Oben gibt es keinen Kragarm, also ist M_${active[0].nr} = 0. Das Kragmoment M_${low.nr} ist`} schon bekannt.`,
      `Span j lies above support j${arm ? `; span ${active[0].nr} is the upper cantilever` : ''}. R_j and L_j are the load terms of span j at the lower and upper end. ${arm ? `The cantilever moments M_${active[0].nr} and M_${low.nr} are` : `There is no cantilever at the top, so M_${active[0].nr} = 0. The cantilever moment M_${low.nr} is`} already known.`) : tx(`Das Feld j liegt über der Stütze j${arm ? `; Feld ${active[0].nr} ist der Kragarm` : ''}. R_j und L_j sind die Belastungsglieder des Felds j am unteren und am oberen Ende. ${arm ? `Am ersten${first[0]} Anker steht das Kragmoment, am Fuss ist das Moment null.` : `Oben gibt es keinen Kragarm: Am ersten Anker ist M_${active[0].nr} = 0, ebenso das Moment am Fuss.`}`,
      `Span j lies above support j${arm ? `; span ${active[0].nr} is the cantilever` : ''}. R_j and L_j are the load terms of span j at the lower and upper end. ${arm ? `The cantilever moment acts at the first anchor${first[1]}, at the toe the moment is zero.` : `There is no cantilever at the top: at the first anchor M_${active[0].nr} = 0, and so is the moment at the toe.`}`));
    if (off.length) body += given(tx('j − 1 und j + 1 sind die nächsten Stützen, die mittragen.', 'j − 1 and j + 1 are the next supports that carry load.'));
    body += eq('R_j = \\dfrac{1}{l_j^{2}} \\int_0^{l_j} p \\cdot x \\cdot (l_j^{2} - x^{2}) \\, dx');
    body += given(tx('x zählt ab dem oberen Ende des Felds, für L_j ab dem unteren. Bei gleichmässiger Last p gibt das R_j = L_j = p · l_j²/4. V_j,o und V_j,u sind die Auflagerkräfte des Felds oben und unten, wenn es allein als einfacher Balken trägt. Bei gleichmässiger Last sind beide p · l_j/2.',
      'x is measured from the upper end of the span, for L_j from the lower end. For a uniform load p this gives R_j = L_j = p · l_j²/4. V_j,t and V_j,b are the support forces of the span at the top and bottom if it acts alone as a simple beam. For a uniform load both are p · l_j/2.'));
    body += eq(`V_{j,${L('o', 't')}} = \\dfrac{1}{l_j} \\int_0^{l_j} p \\cdot (l_j - x) \\, dx`) + eq(`V_{j,${L('u', 'b')}} = \\int_0^{l_j} p \\, dx - V_{j,${L('o', 't')}}`);
    body += spanTable(ctx, stage, active);
  } else body += free ? twoAnchors(ctx, stage, active) : oneAnchor(ctx, stage, active[0]);
  const rows = stage.anchors.map((a) => `<tr data-sk="A${a.nr}">${cellHtml(`${escapeHtml(L('Anker', 'Anchor'))} ${a.nr}`, false)}${cellHtml(length(a.z, d))}${cellHtml(a.slack ? '–' : minus(stepText(a.M, d)))}${cellHtml(`<strong>${minus(stepText(a.A, d))}</strong>`)}</tr>`);
  if (!free) rows.push(`<tr data-sk="B">${cellHtml(escapeHtml(L('Fuss', 'Toe')), false)}${cellHtml(stage.u > 1e-9 ? stepText(stage.zFoot, d) : length(stage.zFoot, d))}${cellHtml(fixed(0, d))}${cellHtml(`<strong>${minus(stepText(stage.B, d))}</strong>`)}</tr>`);
  body += table([[escapeHtml(L('Auflager', 'Support')), false], ['z [m]'], [escapeHtml(L('Stützmoment [kNm/m]', 'Support moment [kNm/m]'))], [escapeHtml(L('Kraft [kN/m]', 'Force [kN/m]'))]], rows);
  const forces = [...stage.anchors.map((a) => a.A), ...(free ? [] : [stage.B])];
  const sum = stepSum(forces, d);
  const load = stepText(stage.sumLoad, d);
  const water = stage.w > 1e-9;
  body += res(`${free ? '\\sum A' : hold('\\sum A + B')} = ${sum.tex} ${relation(sum.calc, load)} ${underlined(`${load}${unit('kN/m')}`)}`);
  // woraus die Summe besteht: bei mehreren Feldern steht sie sonst nirgends als Zahl
  const cantilevers = [arm ? 'F_K' : '', free ? 'F_U' : ''].filter(Boolean);
  const parts = statics ? [` (${[...cantilevers, 'alle V der Felder'].join(' + ')})`, ` (${[...cantilevers, 'all V of the spans'].join(' + ')})`] : ['', ''];
  body += given(tx(`Kontrolle: Die ganze Last aus Erddruck${water ? ' und Wasser' : ''}${stage.u > 1e-9 ? ' bis zum Fussauflager' : ''}${parts[0]} ist ebenfalls ${load}\u00a0kN/m.${checkText(stage)}`, `Check: the whole load from earth pressure${water ? ' and water' : ''}${stage.u > 1e-9 ? ' down to the toe support' : ''}${parts[1]} is ${load}\u00a0kN/m as well.${checkText(stage)}`));

  if (ctx.explain) {
    body += free && !statics
      ? why(tx(`Warum Momente um Anker ${active[0].nr}?`, `Why moments about anchor ${active[0].nr}?`), [
        tx(`Um diesen Punkt hat A_${active[0].nr} keinen Hebel. So bleibt A_${low.nr} als einzige Unbekannte.`, `About this point A_${active[0].nr} has no lever arm. This leaves A_${low.nr} as the only unknown.`),
      ])
      : statics
      ? why(tx('Warum braucht es die Stützmomente?', 'Why are the support moments needed?'), [
        tx('Bei mehr als zwei Stützen reicht das Gleichgewicht nicht: Es gibt mehr unbekannte Kräfte als Gleichungen. Die fehlende Bedingung liefert die Verformung. Die Wand läuft über jeder Stütze ohne Knick durch.',
          'With more than two supports equilibrium is not enough: there are more unknown forces than equations. The missing condition comes from the deformation. The wall passes over every support without a kink.'),
      ])
      : why(tx('Warum Momente um das Fussauflager?', 'Why moments about the toe support?'), [
        tx('Um diesen Punkt hat die Fusskraft B keinen Hebel. So bleibt die Ankerkraft als einzige Unbekannte.', 'About this point the toe force B has no lever arm. This leaves the anchor force as the only unknown.'),
      ]);
  }
  addStep(ctx, L(`Durchlaufträger im Endzustand (${figureName(stage.figure)})`, `Continuous beam in the final stage (${figureName(stage.figure)})`), body);
  sketchLast(ctx, 'wallLoad', data(ctx, sheet, { stage }));
}
// Felder mit Länge und Belastungsgliedern, dazu die Gleichung über jeder inneren Stütze mit Zahlen
// active: die Anker, die mittragen; ein Feld heisst nach der Stütze an seinem unteren Ende
function spanTable(ctx, stage, active) {
  const d = ctx.d;
  const free = stage.free;
  const last = free ? 0 : stage.anchors.length + 1; // ohne Fussauflager endet das unterste Feld am letzten Anker
  const name = (nr) => (nr === last ? L('Fuss', 'toe') : `A<sub>${nr}</sub>`);
  const nrs = [...active.map((a) => a.nr), ...(free ? [] : [last])];
  const spans = stage.beam.spans.map((s, i) => ({ up: nrs[i], nr: nrs[i + 1], l: stepText(s.l, d), R: stepText(s.R / s.l, d), L: stepText(s.L / s.l, d), Vo: stepText(loadMoment(s.load, s.to) / s.l, d), Vu: stepText(loadForce(s.load) - loadMoment(s.load, s.to) / s.l, d) }));
  const rows = spans.map((s) => `<tr>${cellHtml(`${s.nr}: ${name(s.up)}\u2060–\u2060${name(s.nr)}`, false)}${cellHtml(s.l)}${cellHtml(minus(s.L))}${cellHtml(minus(s.R))}${cellHtml(minus(s.Vo))}${cellHtml(minus(s.Vu))}</tr>`);
  let html = table([[escapeHtml(L('Feld j', 'Span j')), false], ['l<sub>j</sub> [m]'], ['L<sub>j</sub> [kNm/m]'], ['R<sub>j</sub> [kNm/m]'], [`V<sub>j,${L('o', 't')}</sub> [kN/m]`], [`V<sub>j,${L('u', 'b')}</sub> [kN/m]`]], rows);
  for (let i = 0; i < spans.length - 1; i++) {
    const a = spans[i];
    const b = spans[i + 1];
    const right = -(Number(a.R) * Number(a.l) + Number(b.L) * Number(b.l));
    const exact = -(stage.beam.spans[i].R + stage.beam.spans[i + 1].L);
    const from = b.nr === last ? '' : ` + ${b.l} \\, M_{${b.nr}}`;
    html += eq(`${a.l} \\, M_{${a.up}} + 2 \\cdot ${hold(`(${a.l} + ${b.l})`)} \\, M_{${a.nr}}${from} = -${hold(`(${a.R} \\cdot ${a.l} + ${b.L} \\cdot ${b.l})`)} ${relation(right, stepText(exact, d))} ${stepText(exact, d)}${unit('kNm^2/m')}`);
  }
  // Auflagerkräfte: Anteile der Nachbarfelder als einfache Balken, dazu der Unterschied der Stützmomente
  const M = active.map((a) => stepText(a.M, d));
  const [o, u] = [L('o', 't'), L('u', 'b')];
  html += given(tx('Aus diesen Gleichungen folgen die übrigen Stützmomente:', 'These equations give the remaining support moments:'));
  html += active.slice(1, free ? -1 : undefined).map((a, i) => eq(`M_{${a.nr}} = ${M[i + 1]}${unit('kNm/m')}`)).join('');
  const arm = active[0].z > 1e-9;
  const lowNr = active[active.length - 1].nr;
  // am ersten Anker (und ohne Fussauflager am letzten) fällt auch das Glied mit dem Stützmoment daneben weg
  html += given(tx(`Daraus die Kräfte${arm ? `; bei Anker ${active[0].nr} steht statt V_j,u die Last F_K des Kragarms, und das Glied mit M_j−1 entfällt` : `; bei Anker ${active[0].nr} entfallen V_j,u und das Glied mit M_j−1`}${free ? `; bei Anker ${lowNr} steht statt V_j+1,o die Last F_U, und das Glied mit M_j+1 entfällt` : ''}:`,
    `From them the forces${arm ? `; at anchor ${active[0].nr} the load F_K of the cantilever takes the place of V_j,b, and the term with M_j−1 drops out` : `; at anchor ${active[0].nr} V_j,b and the term with M_j−1 drop out`}${free ? `; at anchor ${lowNr} the load F_U takes the place of V_j+1,t, and the term with M_j+1 drops out` : ''}:`)
    .replace(/<sub>j<\/sub>\+1,([a-z])/g, '<sub>j+1,$1</sub>').replace(/<sub>j<\/sub>([+−])1/g, '<sub>j$11</sub>'));
  html += eq(`A_j = V_{j,${u}} + V_{j+1,${o}} + \\dfrac{M_{j-1} - M_j}{l_j} + \\dfrac{M_{j+1} - M_j}{l_{j+1}}`);
  const quotient = (m1, m0, l) => ({ tex: `\\dfrac{${m1}${signed(minusText(m0))}}{${l}}`, value: (Number(m1) - Number(m0)) / Number(l) });
  active.forEach((a, i) => {
    if (free && i === active.length - 1) { // letzter Anker: Feld darüber und unterer Kragarm
      const s = spans[i - 1];
      const FU = stepText(loadForce(clipLoads(stage.loads, a.z, Infinity, false)), d);
      const up = quotient(M[i - 1], M[i], s.l);
      const shown = stepText(a.A, d);
      html += eq(`A_{${a.nr}} = ${s.Vu}${signed(FU)} + ${up.tex} ${relation(Number(s.Vu) + Number(FU) + up.value, shown)} ${shown}${unit('kN/m')}`);
      return;
    }
    const below = quotient(i + 1 < M.length ? M[i + 1] : '0', M[i], spans[i].l);
    const above = i > 0 ? quotient(M[i - 1], M[i], spans[i - 1].l) : null;
    const start = i > 0 ? spans[i - 1].Vu : a.z > 1e-9 ? stepText(loadForce(clipLoads(stage.loads, 0, a.z, false)), d) : '';
    const calc = (start ? Number(start) : 0) + Number(spans[i].Vo) + (above ? above.value : 0) + below.value;
    const shown = stepText(a.A, d);
    html += eq(`A_{${a.nr}} = ${start ? `${start}${signed(spans[i].Vo)}` : spans[i].Vo}${above ? ` + ${above.tex}` : ''} + ${below.tex} ${relation(calc, shown)} ${shown}${unit('kN/m')}`);
  });
  if (free) return html;
  const end = spans[spans.length - 1];
  const shownB = stepText(stage.B, d);
  const lastM = M[M.length - 1];
  html += eq(`B = V_{${end.nr},${u}} + \\dfrac{M_{${end.up}}}{l_{${end.nr}}} = ${end.Vu} + \\dfrac{${lastM}}{${end.l}} ${relation(Number(end.Vu) + Number(lastM) / Number(end.l), shownB)} ${shownB}${unit('kN/m')}`);
  return html;
}

const minusText = (text) => (String(text).startsWith('-') ? String(text).slice(1) : Number(text) === 0 ? text : `-${text}`);

// Last auf der Wand in diesem Zustand, von oben nach unten (Lastfigur, Wasser und der Rest unter der Sohle zusammen);
// about: Tiefe, um die die Momente der Teile zählen (ein Anker: Fussauflager)
function loadTable(ctx, wall, stage, about, sym = 'z<sub>F</sub>') {
  const d = ctx.d;
  const Z = (z) => (Math.abs(z - stage.h) < 1e-9 || Math.abs(z) < 1e-9 ? length(z, d) : stepText(z, d));
  const loads = about === null ? stage.loads : clipLoads(stage.loads, 0, about, false);
  const rough = loads.some((s) => [s.z0, s.z1].some((z) => Math.abs(z - Number(Z(z))) > 1e-9)); // Knick der Lastfigur, Lastnullpunkt
  const cut = sym === 'z' && Math.abs(stage.Mz - about) > 1e-9; // am Anker ist z die eingegebene Tiefe
  const rows = loads.map((s) => `<tr>${cellHtml(`${Z(s.z0)}\u00a0–\u00a0${Z(s.z1)}`, false)}${cellHtml(minus(stepText(s.p0, d)))}${cellHtml(minus(stepText(s.p1, d)))}${about === null ? '' : `${cellHtml(minus(stepText(loadForce([s]), d)))}${cellHtml(minus(stepText(loadMoment([s], about), d)))}`}</tr>`);
  if (about !== null) rows.push(`<tr>${cellHtml('Σ', false)}${cellHtml('')}${cellHtml('')}${cellHtml(`<strong>${stepText(loadForce(loads), d)}</strong>`)}${cellHtml(`<strong>${stepText(loadMoment(loads, about), d)}</strong>`)}</tr>`);
  const water = stage.w > 1e-9 && loads.some((s) => s.z1 > ctx.model.gws + 1e-9);
  const below = loads.some((s) => s.z0 >= stage.h - 1e-9);
  const [over, under] = [loads.find((s) => Math.abs(s.z1 - stage.h) < 1e-9), loads.find((s) => Math.abs(s.z0 - stage.h) < 1e-9)];
  const jump = over && under && stepText(over.p1, d) !== stepText(under.p0, d);
  let html = given(tx(`Last p auf die Wand: die Lastfigur${water ? ` und der Wasserdruck ${factored(wall) ? 'γ_G · w' : 'w'}` : ''}${below ? `, unter der Sohle der Rest γ_G · ${water ? '(e_ah + w)' : 'e_ah'} − e_ph/${plainNum(PASSIVE_FACTOR)}` : ''}.${jump ? ' An der Sohle springt p: Darüber gilt die Lastfigur, darunter der wirkliche Erddruck.' : ''}${rough ? (cut ? ' Die Tiefen der Lastfigur sind ungerundet, z ist gerundet.' : ' Gerechnet mit ungerundeten Tiefen.') : ''}`,
    `Load p on the wall: the pressure diagram${water ? ` and the water pressure ${factored(wall) ? 'γ_G · w' : 'w'}` : ''}${below ? `, below the base the remainder γ_G · ${water ? '(e_ah + w)' : 'e_ah'} − e_ph/${plainNum(PASSIVE_FACTOR)}` : ''}.${jump ? ' At the base p jumps: above it the pressure diagram applies, below it the real earth pressure.' : ''}${rough ? (cut ? ' The depths of the diagram are unrounded, z is rounded.' : ' Calculated with unrounded depths.') : ''}`));
  html += table([[escapeHtml(L('Tiefe [m]', 'Depth [m]')), false], [`p<sub>${escapeHtml(L('oben', 'top'))}</sub> [kN/m²]`], [`p<sub>${escapeHtml(L('unten', 'bottom'))}</sub> [kN/m²]`],
    ...(about === null ? [] : [[escapeHtml(L('Kraft [kN/m]', 'Force [kN/m]'))], [`${escapeHtml(L('Moment um', 'Moment about'))} ${sym} [kNm/m]`]])], rows);
  return html;
}

// F_K und a_K mit Zahlen. Rechteck: Mitte der Höhe z_1. Trapez: Dreieck (2/3 · z_1) und Rechteck (1/3 · z_1) zusammen
// 2/3 · e_T · z_1, Schwerpunkt 13/36 · z_1 über dem Anker. Mit Wasser am Kragarm oder ohne den ersten Anker nur das Ergebnis
function armLoad(ctx, stage, a, F, arm) {
  const d = ctx.d;
  const wet = stage.w > 1e-9 && ctx.model.gws < a.z - 1e-9;
  if (wet || a.nr !== 1) return given(tx(`Kragarm über Anker ${a.nr}: Seine Last F_K = ${F} kN/m (Fläche der Last darüber) greift a_K = ${arm} m über dem Anker an.`, `Cantilever above anchor ${a.nr}: its load F_K = ${F} kN/m (area of the load above) acts a_K = ${arm} m above the anchor.`));
  const [e, z] = [stepText(stage.e, d), length(a.z, d)];
  const trap = stage.figure === 'trap';
  const [force, lever] = [(trap ? 2 / 3 : 1) * Number(e) * Number(z), (trap ? 13 / 36 : 1 / 2) * Number(z)];
  const [ef, ea] = trap ? ['\\frac{2}{3} \\cdot e_T \\cdot z_1', '\\frac{13}{36} \\cdot z_1'] : ['e_R \\cdot z_1', '\\frac{z_1}{2}'];
  const [nf, na] = trap ? [`\\frac{2}{3} \\cdot ${e} \\cdot ${z}`, `\\frac{13}{36} \\cdot ${z}`] : [`${e} \\cdot ${z}`, `\\frac{${z}}{2}`];
  return given(trap
    ? tx('Kragarm über Anker 1: seine Last F_K und ihr Abstand a_K vom Anker, aus dem Dreieck und dem Rechteck der Lastfigur.', 'Cantilever above anchor 1: its load F_K and its distance a_K from the anchor, from the triangle and the rectangle of the pressure diagram.')
    : tx('Kragarm über Anker 1: seine Last F_K und ihr Abstand a_K vom Anker.', 'Cantilever above anchor 1: its load F_K and its distance a_K from the anchor.'))
    + eq(`F_K = ${ef} = ${hold(nf)} ${relation(force, F)} ${F}${unit('kN/m')}`)
    + eq(`a_K = ${ea} = ${hold(na)} ${relation(lever, arm)} ${arm}${unit('m')}`);
}

// Kragarm über dem obersten tragenden Anker: seine Last F_K und ihr Abstand a_K geben das Stützmoment dort
function armText(ctx, stage, a) {
  const d = ctx.d;
  if (a.z <= 1e-9) return '';
  const force = loadForce(clipLoads(stage.loads, 0, a.z, false));
  if (!(force > 1e-9)) return '';
  const F = stepText(force, d);
  const arm = stepText(loadMoment(stage.loads, a.z) / force, d);
  const shown = stepText(a.M, d);
  return armLoad(ctx, stage, a, F, arm)
    + eq(`M_{${a.nr}} = -F_K \\cdot a_K = ${hold(`-${F} \\cdot ${arm}`)} ${relation(-Number(F) * Number(arm), shown)} ${shown}${unit('kNm/m')}`);
}

// Ohne Fussauflager: Kragarm unter dem letzten tragenden Anker, seine Last F_U und ihr Abstand a_U geben das Stützmoment dort.
// Rechteck: Mitte des Kragarms; Trapez: 2/3 · e_T · (h − z_n), Schwerpunkt 13/36 · (h − z_n) unter dem Anker (wie oben).
// Mit Wasser oder über einen ausgefallenen Anker hinweg: Kraft und Moment aus der Tabelle der Last darunter
function lowArmText(ctx, wall, stage, a) {
  const d = ctx.d;
  const force = loadForce(clipLoads(stage.loads, a.z, Infinity, false));
  if (!(force > 1e-9)) return '';
  const F = stepText(force, d);
  const arm = stepText(-a.M / force, d);
  const shown = stepText(a.M, d);
  const moment = eq(`M_{${a.nr}} = -F_U \\cdot a_U = ${hold(`-${F} \\cdot ${arm}`)} ${relation(-Number(F) * Number(arm), shown)} ${shown}${unit('kNm/m')}`);
  if (stage.w > 1e-9 || a.nr !== stage.anchors.length) {
    const cut = stage.loads.some((s) => s.z0 < a.z - 1e-6 && s.z1 > a.z + 1e-6 && Math.abs(s.p1 - s.p0) > 1e-6); // p am Anker liegt zwischen zwei Zeilen
    const below = clipLoads(stage.loads, a.z, Infinity, false);
    // die letzte Zeile mit Zahlen: Rechteck und Dreieck mit den Abständen ihrer Schwerpunkte; gibt es nur eine Zeile, ist das schon das Ergebnis
    const one = below.length === 1;
    const last = below[below.length - 1];
    const Z = (z) => depthText(z, d);
    const [p0, p1, z0, z1, zn] = [stepText(last.p0, d), stepText(last.p1, d), Z(last.z0), Z(last.z1), length(a.z, d)];
    const l = last.z1 - last.z0;
    const off = last.z0 - a.z;
    const tri = Math.abs(last.p1 - last.p0) > 1e-9;
    // Geht die Zeile mit den gezeigten Zahlen nicht genau auf, haben die Teilkräfte eine Stelle mehr und davor steht „≈“ (Prüfung 25.12.2026).
    // Ein Rechteck allein ist schon die Kraft der Zeile: Im Moment steht dieselbe Zahl wie in der Zeile davor
    const ls = Number(z1) - Number(z0);
    const parts = [last.p0 * l, ((last.p1 - last.p0) / 2) * l];
    const byShown = [Number(p0) * ls, ((Number(p1) - Number(p0)) / 2) * ls];
    const exact = parts.every((v, i) => stepText(v, d) === stepText(byShown[i], d));
    const [R, D] = parts.map((v) => (exact || !tri ? stepText(v, d) : midText(v, d)));
    const goes = exact ? '=' : relation(byShown[0], R) === '=' && relation(byShown[1], D) === '=' ? '=' : '\\approx';
    const [aR, aD, lt] = [Z(off + l / 2), Z(off + (2 * l) / 3), Z(l)];
    const offs = Number(z0) - Number(zn);
    const same = (v, text) => (relation(v, text) === '=' ? '=' : '≈');
    const isR = same(offs + Number(lt) / 2, aR);
    const isD = tri ? same(offs + (2 * Number(lt)) / 3, aD) : '';
    const [f1, m1] = [stepText(loadForce([last]), d), stepText(turning([last], a.z, stage.h), d)];
    const from = off > 1e-9 ? `(${z0} − ${zn}) + ` : '';
    const plusD = Number(D) < 0 ? ` - ${D.replace('-', '')}` : ` + ${D}`;
    const sum = `${R}${tri ? plusD : ''}`;
    const turn = `${R} \\cdot ${aR}${tri ? `${plusD} \\cdot ${aD}` : ''}`;
    const turned = Number(R) * Number(aR) + (tri ? Number(D) * Number(aD) : 0);
    const first = given(tx(`${one ? 'So entsteht die Zeile' : 'So entsteht die letzte Zeile'}${tri ? ' aus Rechteck und Dreieck' : ''}. Schwerpunkt unter dem Anker: ${tri ? 'Rechteck ' : ''}${from}${lt} / 2 ${isR} ${aR} m${tri ? `, Dreieck ${from}2 · ${lt} / 3 ${isD} ${aD} m` : ''}.`,
      `${one ? 'This is how the row is obtained' : 'This is how the last row is obtained'}${tri ? ' from rectangle and triangle' : ''}. Centroid below the anchor: ${tri ? 'rectangle ' : ''}${from}${lt} / 2 ${isR} ${aR} m${tri ? `, triangle ${from}2 · ${lt} / 3 ${isD} ${aD} m` : ''}.`))
      + eq(`${one ? 'F_U = ' : ''}${p0} \\cdot ${hold(`(${z1} - ${z0})`)}${tri ? ` + \\dfrac{${p1} - ${p0}}{2} \\cdot ${hold(`(${z1} - ${z0})`)} ${goes} ${hold(sum)}` : ''} ${relation(tri ? Number(R) + Number(D) : byShown[0], f1)} ${f1}${unit('kN/m')}`)
      + eq(`${one ? `M_{${a.nr}} = -${tri ? `(${turn})` : turn}` : turn} ${relation((one ? -1 : 1) * turned, one ? shown : m1)} ${one ? shown : m1}${unit('kNm/m')}`);
    return turnTable(ctx, wall, stage, a, below, tx(
      `Kragarm unter Anker ${a.nr}: Die Last darunter gibt die Kraft F_U und das Moment um den Anker.${cut ? ' Der Druck p am Anker liegt geradlinig zwischen den Werten der Tabelle oben.' : ''}`,
      `Cantilever below anchor ${a.nr}: the load below it gives the force F_U and the moment about the anchor.${cut ? ' The pressure p at the anchor lies on a straight line between the values of the table above.' : ''}`))
      + first
      + (one ? '' : given(tx('Die Summen geben F_U und das Stützmoment, dieses mit Minus (Zug auf der Erdseite):', 'The sums give F_U and the support moment, the latter with a minus sign (tension on the soil side):'))
        + eq(`F_U = ${F}${unit('kN/m')}`) + eq(`M_{${a.nr}} = ${shown}${unit('kNm/m')}`));
  }
  const [e, h, z] = [stepText(stage.e, d), length(stage.h, d), length(a.z, d)];
  const l = Number(h) - Number(z);
  const trap = stage.figure === 'trap';
  const [force2, lever] = [(trap ? 2 / 3 : 1) * Number(e) * l, (trap ? 13 / 36 : 1 / 2) * l];
  const by = `(h - z_${a.nr})`;
  const num = `(${h} - ${z})`;
  return given(trap
    ? tx(`Kragarm unter Anker ${a.nr}: seine Last F_U und ihr Abstand a_U vom Anker, aus dem Rechteck und dem Dreieck der Lastfigur.`, `Cantilever below anchor ${a.nr}: its load F_U and its distance a_U from the anchor, from the rectangle and the triangle of the pressure diagram.`)
    : tx(`Kragarm unter Anker ${a.nr}: seine Last F_U und ihr Abstand a_U vom Anker.`, `Cantilever below anchor ${a.nr}: its load F_U and its distance a_U from the anchor.`))
    + eq(`F_U = ${trap ? `\\frac{2}{3} \\cdot e_T \\cdot ${by}` : `e_R \\cdot ${by}`} = ${hold(`${trap ? '\\frac{2}{3} \\cdot ' : ''}${e} \\cdot ${num}`)} ${relation(force2, F)} ${F}${unit('kN/m')}`)
    + eq(`a_U = ${trap ? `\\frac{13}{36} \\cdot ${by}` : `\\frac{h - z_${a.nr}}{2}`} = ${hold(trap ? `\\frac{13}{36} \\cdot ${num}` : `\\frac{${h} - ${z}}{2}`)} ${relation(lever, arm)} ${arm}${unit('m')}`)
    + moment;
}

// Moment der Last um die Tiefe z, unten drehend positiv; die Last endet an der Sohle
const turning = (segs, z, h) => loadForce(segs) * (h - z) - loadMoment(segs, h);

// Tiefe und Länge im Rechenweg: eingegebene wie eingegeben, gerechnete (Knick der Lastfigur) mit mindestens drei Stellen
const depthText = (z, d) => (d < 3 ? length(z, d) : midText(z, d));

// Last mit Kraft und Moment um den Anker a: die ganze (zwei tragende Anker ohne Fussauflager) oder loads mit eigenem Text intro
function turnTable(ctx, wall, stage, a, loads = stage.loads, intro = '') {
  const d = ctx.d;
  const Z = (z) => depthText(z, d);
  const rough = loads.some((s) => [s.z0, s.z1].some((z) => Math.abs(z - Number(Z(z))) > 1e-9));
  const rows = loads.map((s) => `<tr>${cellHtml(`${Z(s.z0)}\u00a0–\u00a0${Z(s.z1)}`, false)}${cellHtml(minus(stepText(s.p0, d)))}${cellHtml(minus(stepText(s.p1, d)))}${cellHtml(minus(stepText(loadForce([s]), d)))}${cellHtml(minus(stepText(turning([s], a.z, stage.h), d)))}</tr>`);
  if (rows.length > 1) rows.push(`<tr>${cellHtml('Σ', false)}${cellHtml('')}${cellHtml('')}${cellHtml(`<strong>${stepText(loadForce(loads), d)}</strong>`)}${cellHtml(`<strong>${stepText(turning(loads, a.z, stage.h), d)}</strong>`)}</tr>`);
  const water = stage.w > 1e-9;
  return given((intro || tx(`Last p auf die Wand: die Lastfigur${water ? ` und der Wasserdruck ${factored(wall) ? 'γ_G · w' : 'w'}` : ''}. Moment um Anker ${a.nr}: Kraft mal Tiefe ihres Schwerpunkts unter dem Anker, Kräfte darüber zählen negativ.`,
    `Load p on the wall: the pressure diagram${water ? ` and the water pressure ${factored(wall) ? 'γ_G · w' : 'w'}` : ''}. Moment about anchor ${a.nr}: force times depth of its centroid below the anchor, forces above it count as negative.`)) + (rough ? unrounded() : ''))
    + table([[escapeHtml(L('Tiefe [m]', 'Depth [m]')), false], [`p<sub>${escapeHtml(L('oben', 'top'))}</sub> [kN/m²]`], [`p<sub>${escapeHtml(L('unten', 'bottom'))}</sub> [kN/m²]`],
      [escapeHtml(L('Kraft [kN/m]', 'Force [kN/m]'))], [`${escapeHtml(L('Moment um Anker', 'Moment about anchor'))} ${a.nr} [kNm/m]`]], rows);
}
function twoAnchors(ctx, stage, [a, b]) {
  const d = ctx.d;
  const MA = stepText(turning(stage.loads, a.z, stage.h), d);
  const [za, zb] = [length(a.z, d), length(b.z, d)];
  const sum = stepText(stage.sumLoad, d);
  const [A, B] = [stepText(a.A, d), stepText(b.A, d)];
  return eq(`A_{${b.nr}} = \\dfrac{M_A}{z_{${b.nr}} - z_{${a.nr}}} = \\dfrac{${MA}}{${zb} - ${za}} ${relation(Number(MA) / (Number(zb) - Number(za)), B)} ${B}${unit('kN/m')}`)
    + given(tx(`M_A ist das Moment der ganzen Last um Anker ${a.nr} (${stage.loads.length > 1 ? 'Summe in' : 'letzte Spalte'} der Tabelle).`, `M_A is the moment of the whole load about anchor ${a.nr} (${stage.loads.length > 1 ? 'sum in' : 'last column of'} the table).`))
    + eq(`A_{${a.nr}} = \\sum p - A_{${b.nr}} = ${hold(`${sum} - ${B}`)} ${relation(Number(sum) - Number(B), A)} ${A}${unit('kN/m')}`);
}

// Ein Anker: Momente um das Fussauflager geben die Ankerkraft
function oneAnchor(ctx, stage, a) {
  const d = ctx.d;
  const MF = stepText(loadMoment(stage.loads, stage.zFoot), d);
  const zF = stepText(stage.zFoot, d);
  const z1 = length(a.z, d);
  const [A, B, sum] = [a.A, stage.B, stage.sumLoad].map((value) => stepText(value, d));
  return eq(`A_${a.nr} = \\dfrac{M_F}{z_F - z_${a.nr}} = \\dfrac{${MF}}{${zF} - ${z1}} ${relation(Number(MF) / (Number(zF) - Number(z1)), A)} ${A}${unit('kN/m')}`)
    + given(tx('M_F ist das Moment der ganzen Last um das Fussauflager in der Tiefe z_F (Summe in der Tabelle).', 'M_F is the moment of the whole load about the toe support at the depth z_F (sum in the table).'))
    + eq(`B = \\sum p - A_${a.nr} = ${hold(`${sum} - ${A}`)} ${relation(Number(sum) - Number(A), B)} ${B}${unit('kN/m')}`);
}

// Lastnullpunkt unter der Sohle: Zahlen im Endzustand
function zeroText(ctx, sheet, stage) {
  const d = ctx.d;
  const zF = stepText(stage.zFoot, d);
  if (stage.u <= 1e-9) {
    const first = stage.pressures.ep.passive.parts[0];
    const [cHelps, qHelps] = [first && first.c > 0, sheet.beam.pSole > 0];
    const [why1, why2] = cHelps && qHelps ? ['dank Kohäsion und Auflast auf der Sohle ', 'thanks to cohesion and the surcharge on the base '] : cHelps ? ['dank Kohäsion ', 'thanks to cohesion '] : qHelps ? ['dank der Auflast auf der Sohle ', 'thanks to the surcharge on the base '] : ['', ''];
    // mit Zahlen: Sonst fehlt auf dem Blatt die Formel für den Erdwiderstand, den die anderen Bauzustände brauchen
    const at = stage.h + 1e-6;
    const g = factorText(sheet.beam.gammaG);
    const F = plainNum(PASSIVE_FACTOR);
    const wet = stage.w > 1e-9;
    const [ep, ea, w] = [stage.pressures.passive, stage.pressures.active, stage.pressures.water].map((segs) => stepText(pressureAt(segs, at), d));
    const back = stepText(pushAt(sheet.beam, stage, at), d);
    // hinten hält sich der Boden durch Kohäsion selbst und vorne beginnt der Widerstand bei null: 0 gegen 0 ist kein „mehr“
    if (pressureAt(stage.pressures.passive, at) < 1e-3 && pushAt(sheet.beam, stage, at) < 1e-3) return given(tx('Fussauflager: Gleich unter der Sohle drückt von hinten nichts mehr, der Boden hält sich dort durch die Kohäsion selbst. Der Erdwiderstand wächst ab der Sohle. Der Lastnullpunkt liegt darum in der Sohle.', 'Toe support: just below the base nothing presses from behind any more, the soil holds itself there through cohesion. The passive resistance grows from the base. The point of zero load is therefore at the base.'));
    const Kf = fixed(first.K, 3);
    const s0 = stepText(first.sv, d);
    const cf = first.c > 0 ? plainNum(first.c) : '';
    const held = stepText(Number(ep) / PASSIVE_FACTOR, d);
    return given(tx(`Fussauflager: Der Boden hält ${why1}schon in der Sohle mehr als den Druck von hinten, der Lastnullpunkt liegt dort. Vor der Wand zählt der Boden ab der Sohle${first.sv > 1e-9 ? ' und die Auflast darauf' : ''}, hier gleich unter der Sohle:`, `Toe support: ${why2}the soil already resists more than the pressure from behind at the base, the point of zero load is there. In front of the wall the soil counts from the base${first.sv > 1e-9 ? ' and the surcharge on it' : ''}, here just below the base:`))
      + eq(`e_{ph} = K_{ph} \\cdot \\sigma_{v,\\text{${L('vorn', 'front')}}}${cf ? ' + 2 \\cdot c \\cdot \\sqrt{K_{ph}}' : ''} = ${hold(`${Kf} \\cdot ${s0}${cf ? ` + 2 \\cdot ${cf} \\cdot \\sqrt{${Kf}}` : ''}`)} ${relation(Number(Kf) * Number(s0) + (cf ? 2 * Number(cf) * Math.sqrt(Number(Kf)) : 0), ep)} ${ep}${unit('kN/m^2')}`)
      + eq(`\\dfrac{e_{ph}}{${F}} = \\dfrac{${ep}}{${F}} ${relation(Number(ep) / PASSIVE_FACTOR, held)} ${held}${unit('kN/m^2')}`)
      + eq(`\\gamma_G \\cdot ${wet ? '(e_{ah} + w)' : 'e_{ah}'} = ${hold(`${g} \\cdot ${wet ? `(${ea} + ${w})` : ea}`)} ${relation(Number(g) * (Number(ea) + (wet ? Number(w) : 0)), back)} ${back}${unit('kN/m^2')}`);
  }
  const p = (segs) => pressureAt(segs, stage.zFoot);
  const [ep, ea, w] = [stage.pressures.passive, stage.pressures.active, stage.pressures.water].map((segs) => stepText(p(segs), d));
  const g = factorText(sheet.beam.gammaG);
  const water = stage.w > 1e-9;
  const front = stage.pressures.ep.passive.parts.some((q) => q.wet && q.top < stage.zFoot - 1e-9);
  const right = Number(g) * (Number(ea) + (water ? Number(w) : 0));
  const wall = sheet.beam;
  const back = stepText(pushAt(wall, stage, stage.zFoot), d);
  // an einer Schichtgrenze springt der Druck: dort sind beide Seiten nicht gleich, die Drücke gleich darüber und darunter zeigen es
  const even = evenAt(wall, stage);
  const [over, under] = [stage.zFoot - 1e-6, stage.zFoot + 1e-6].map((z) => ({ hold: pressureAt(stage.pressures.passive, z) / PASSIVE_FACTOR, push: pushAt(wall, stage, z) }));
  const jump = !even && !Number.isFinite(stage.skipped) && over.hold < over.push && under.hold > under.push;
  const [o1, o2, u1, u2] = [over.hold, over.push, under.hold, under.push].map((value) => stepText(value, d));
  const [holds, pushes] = [`e_ph/${plainNum(PASSIVE_FACTOR)}`, `γ_G · ${water ? '(e_ah + w)' : 'e_ah'}`];
  const F = plainNum(PASSIVE_FACTOR);
  return note(tx(`Unter der Sohle wächst der Erdwiderstand. In der Tiefe z_F ist er, geteilt durch ${plainNum(PASSIVE_FACTOR)}, gerade so gross wie der Druck von hinten: Dort liegt das Fussauflager.`,
    `Below the base the passive resistance grows. At the depth z_F, divided by ${plainNum(PASSIVE_FACTOR)}, it just equals the pressure from behind: the toe support is there.`))
    + (even ? '' : given(tx(`Fussauflager in der Tiefe z_F = ${zF} m, ${stepText(stage.u, d)} m unter der Sohle.`, `Toe support at the depth z_F = ${zF} m, ${stepText(stage.u, d)} m below the base.`)))
    + (even ? given(tx(`Durch Probieren gefunden: z_F = ${zF} m, ${stepText(stage.u, d)} m unter der Sohle. Die Drücke in dieser Tiefe; vor der Wand zählt der Boden ab der Sohle${front ? ', unter Wasser mit γ′' : ''}:`, `Found by trial: z_F = ${zF} m, ${stepText(stage.u, d)} m below the base. The pressures at this depth; in front of the wall the soil counts from the base${front ? ', with γ′ below water' : ''}:`)) + depthPressures(ctx, stage, stage.zFoot, [ep, ea]) : '')
    + (jump ? given(tx(`Dort ist eine Schichtgrenze. Gleich darüber ist ${holds} = ${o1} kN/m² noch kleiner als ${pushes} = ${o2} kN/m², gleich darunter ist ${holds} = ${u1} kN/m² grösser als ${pushes} = ${u2} kN/m².`,
      `There is a layer boundary. Just above it ${holds} = ${o1} kN/m² is still smaller than ${pushes} = ${o2} kN/m², just below it ${holds} = ${u1} kN/m² is larger than ${pushes} = ${u2} kN/m².`)) : '')
    + (even ? eq(`\\dfrac{e_{ph}}{${F}} = \\dfrac{${ep}}{${F}} ${relation(Number(ep) / PASSIVE_FACTOR, back)} ${back}${unit('kN/m^2')}`)
      + eq(`\\gamma_G \\cdot ${water ? '(e_{ah} + w)' : 'e_{ah}'} = ${hold(`${g} \\cdot ${water ? `(${ea} + ${w})` : ea}`)} ${relation(right, back)} ${back}${unit('kN/m^2')}`) : '')
    + given(Number.isFinite(stage.skipped)
      ? tx(`Schon in ${stepText(stage.skipped, d)} m Tiefe wäre ein Lastnullpunkt, die feste Lage dort ist aber zu dünn, um die Wand zu halten. Zwischen Sohle und z_F wirkt auf die Wand der Unterschied zwischen dem Druck von hinten und dem Erdwiderstand durch ${plainNum(PASSIVE_FACTOR)}.`,
        `There is a point of zero load already at a depth of ${stepText(stage.skipped, d)} m, but the firm layer there is too thin to hold the wall. Between the base and z_F the difference between the pressure from behind and the passive resistance divided by ${plainNum(PASSIVE_FACTOR)} acts on the wall.`)
      : tx('Zwischen Sohle und z_F wirkt noch der Rest des Drucks von hinten auf die Wand.', 'Between the base and z_F the remaining pressure from behind still acts on the wall.'));
}
// Erdwiderstand und aktiver Erddruck in der Tiefe z unter der Sohle: senkrechte Spannung vor und hinter der Wand mal Beiwert
function depthPressures(ctx, stage, z, [ep, ea]) {
  const d = ctx.d;
  const { active, passive } = stage.pressures.ep;
  const Z = (value) => stepText(value, d);
  // Summe γ · Δz über die Teilschichten zwischen der Sohle und z
  const layers = (parts) => parts.filter((p) => p.bottom > stage.h + 1e-9 && p.top < z - 1e-9)
    .map((p) => ({ g: plainNum(p.gammaEff), dz: Z(Math.min(p.bottom, z) - Math.max(p.top, stage.h)) }));
  const line = (name, start, parts, value) => {
    const list = layers(parts);
    const calc = Number(start) + list.reduce((sum, l) => sum + Number(l.g) * Number(l.dz), 0);
    const terms = list.map((l) => `${l.g} \\cdot ${l.dz}`).join(' + ');
    const shown = Z(value);
    return eq(`\\sigma_{v,\\text{${name}}} = ${hold(Number(start) ? `${start} + ${terms}` : terms)} ${relation(calc, shown)} ${shown}${unit('kN/m^2')}`);
  };
  const at = (parts) => parts.find((p) => z > p.top - 1e-9 && z <= p.bottom + 1e-9);
  const front = at(passive.parts);
  const back = at(active.parts);
  if (!front || !back) return '';
  const base = active.parts.find((p) => stage.h > p.top - 1e-9 && stage.h <= p.bottom + 1e-9);
  const [nf, nb] = [L('vorn', 'front'), L('hinten', 'back')];
  const [sf, sb] = [svAt(front, z), svAt(back, z)];
  const Kf = fixed(front.K, 3);
  const q0 = passive.parts[0].sv;
  let html = q0 > 1e-9 ? given(tx(`${Z(q0)} kN/m² ist die Auflast auf der Sohle.`, `${Z(q0)} kN/m² is the surcharge on the base.`)) : '';
  html += line(nf, Z(q0), passive.parts, sf);
  const cf = front.c > 0 ? plainNum(front.c) : '';
  html += eq(`e_{ph} = K_{ph} \\cdot \\sigma_{v,\\text{${nf}}}${cf ? ' + 2 \\cdot c \\cdot \\sqrt{K_{ph}}' : ''} = ${hold(`${Kf} \\cdot ${Z(sf)}${cf ? ` + 2 \\cdot ${cf} \\cdot \\sqrt{${Kf}}` : ''}`)} ${relation(Number(Kf) * Number(Z(sf)) + (cf ? 2 * Number(cf) * Math.sqrt(Number(Kf)) : 0), ep)} ${ep}${unit('kN/m^2')}`);
  html += line(nb, base ? Z(svAt(base, stage.h)) : '0', active.parts, sb);
  const own = activeLoads(stage.pressures.ep).find((q) => z > q.z0 - 1e-9 && z <= q.z1 + 1e-9);
  if (own) {
    const Kb = fixed(own.K, 3);
    const cb = !own.min && own.part.c > 0 ? plainNum(own.part.c) : '';
    html += eq(`e_{ah} = K_{ah} \\cdot \\sigma_{v,\\text{${nb}}}${cb ? ' - 2 \\cdot c \\cdot \\sqrt{K_{ah}}' : ''} = ${hold(`${Kb} \\cdot ${Z(sb)}${cb ? ` - 2 \\cdot ${cb} \\cdot \\sqrt{${Kb}}` : ''}`)} ${relation(Number(Kb) * Number(Z(sb)) - (cb ? 2 * Number(cb) * Math.sqrt(Number(Kb)) : 0), ea)} ${ea}${unit('kN/m^2')}`);
    if (own.min) html += given(tx('Dort gilt der Mindesterddruck (φ = 40° ohne Kohäsion), er ist grösser als der Druck mit Kohäsion.', 'The minimum earth pressure applies there (φ = 40° without cohesion), it is larger than the pressure with cohesion.'));
  } else html += given(tx('Der Boden hält sich dort durch die Kohäsion selbst: e_ah = 0.', 'There the soil holds itself through cohesion: e_ah = 0.'));
  return html;
}
const checkText = (stage) => (Math.abs(stage.sumLoad - stage.sumReact) < 1e-6 ? '\u00a0✓' : '');

// Ohne Fussauflager: der Endzustand mit beiden Lastfiguren nebeneinander (mit nur einer steht alles im Schritt davor)
function figuresStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  if (wall.finals.length < 2) return;
  let body = note(tx('Dieselbe Rechnung mit jeder Lastfigur. Fett steht je Anker und beim Moment der grössere Wert: Er zählt.', 'The same calculation with each pressure diagram. The larger value for each anchor and for the moment is bold: it counts.'));
  const rows = wall.finals.map((stage) => `<tr>${cellHtml(escapeHtml(figureName(stage.figure)), false)}${cellHtml(fixed(stage.e, d))}${stage.anchors.map((a, i) => cellHtml(strong(minus(fixed(a.A, d)), same(a.A, wall.maxA[i].A)))).join('')}${cellHtml(strong(minus(fixed(stage.M, d)), same(Math.abs(stage.M), wall.M)))}${cellHtml(fixed(stage.Mz, 2))}</tr>`);
  body += table([[escapeHtml(L('Lastfigur', 'Diagram')), false], ['e<sub>R</sub>, e<sub>T</sub>'], ...wall.anchors.map((_, i) => [`A<sub>${i + 1}</sub>`]), ['M'], [escapeHtml(L('bei z [m]', 'at z [m]'))]], rows);
  body += `<p class="gb-muted gb-table-units">${escapeHtml(L('e in kN/m², A in kN/m, M in kNm/m; M positiv im Feld (Zug auf der Luftseite), negativ über den Ankern (Zug auf der Erdseite)', 'e in kN/m², A in kN/m, M in kNm/m; M positive in the span (tension on the excavation side), negative at the anchors (tension on the soil side)'))}</p>`;
  addStep(ctx, L('Beide Lastfiguren', 'Both pressure diagrams'), body);
}

function stagesStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  if (alone(wall)) {
    figuresStep(ctx, sheet);
    return;
  }
  const n = wall.anchors.length;
  let body = note(tx(
    'Dieselbe Rechnung für jeden Bauzustand, mit seiner Aushubtiefe h, dem Erddruck E_ah bis dorthin und den schon gesetzten Ankern. Fett steht je Anker und beim Moment der grösste Wert: Er zählt für diesen Anker bzw. für das Profil.',
    'The same calculation for each construction stage, with its excavation depth h, the earth pressure E_ah down to it and the anchors already installed. The largest value for each anchor and for the moment is bold: it counts for this anchor and for the section.',
  ));
  const zero = wall.foot === 'zero';
  const rows = wall.stages.map((stage) => {
    const beam = stage.kind === 'beam';
    const A = Array.from({ length: n }, (_, i) => {
      const a = beam ? stage.anchors[i] : null;
      return cellHtml(a ? strong(minus(fixed(a.A, d)), same(a.A, wall.maxA[i].A)) : '–');
    }).join('');
    return `<tr>${cellHtml(`${stage.nr === 0 ? escapeHtml(L('0 (Voraushub)', '0 (initial excavation)')) : `${stage.nr}, ${escapeHtml(figureName(stage.figure))}`}`, false)}${cellHtml(length(stage.h, d))}${cellHtml(beam ? fixed(stage.e, d) : '–')}${zero ? cellHtml(beam ? stepText(stage.zFoot, d) : '–') : ''}${A}${cellHtml(beam ? minus(fixed(stage.B, d)) : '–')}${cellHtml(strong(minus(fixed(stage.M, d)), same(Math.abs(stage.M), wall.M)))}${cellHtml(fixed(stage.Mz, 2))}</tr>`;
  });
  body += table([[escapeHtml(L('Bauzustand', 'Stage')), false], ['h [m]'], ['e<sub>R</sub>, e<sub>T</sub>'], ...(zero ? [['z<sub>F</sub> [m]']] : []), ...wall.anchors.map((_, i) => [`A<sub>${i + 1}</sub>`]), ['B'], [escapeHtml(L('M', 'M'))], [escapeHtml(L('bei z [m]', 'at z [m]'))]], rows);
  body += `<p class="gb-muted gb-table-units">${escapeHtml(L('e in kN/m², A und B in kN/m, M in kNm/m; M positiv im Feld (Zug auf der Luftseite), negativ über den Ankern, unter dem Fussauflager und beim Voraushub (Zug auf der Erdseite)', 'e in kN/m², A and B in kN/m, M in kNm/m; M positive in the span (tension on the excavation side), negative at the anchors, below the toe support and for the initial excavation (tension on the soil side)'))}</p>`;
  if (n > 1) {
    const wet = finite(sheet.gws) && sheet.gws < sheet.H - 1e-9;
    body += given(tx(`Vor der Wand steht in jedem Zustand der Boden, der unter der Aushubtiefe h liegt.${wet ? ' Das Wasser davor ist bis h abgesenkt; hinter der Wand gilt w = γ_w · (h − z_GWS), bei h über dem Grundwasserspiegel w = 0.' : ''}`,
      `In each stage the soil in front of the wall is the soil below the excavation depth h.${wet ? ' The water in front is lowered to h; behind the wall w = γ_w · (h − z_GWL), with h above the groundwater level w = 0.' : ''}`));
  }
  if (wall.stages.some((stage) => !stage.last && stage.figure === 'trap' && stage.slack.length)) {
    body += given(tx('Das Trapez richtet sich in jedem Zustand nach der obersten und der untersten gesetzten Lage, auch wenn ein Anker rechnerisch nicht mitträgt.', 'In each stage the trapezoid follows the top and the bottom installed level, even if an anchor does not carry load by calculation.'));
  }
  // Kragarm über einen ausgefallenen obersten Anker hinweg, wenn der Endzustand das nicht schon zeigt
  if (wall.stages.some((stage) => !stage.last && stage.slack && stage.slack.includes(1))) {
    body += given(tx('Trägt Anker 1 nicht mit, reicht der Kragarm bis zum nächsten Anker, der trägt: Seine Last F_K ist dann die ganze Last darüber, das Kragmoment ihr Moment um diesen Anker.', 'If anchor 1 does not carry load, the cantilever reaches down to the next anchor that does: its load F_K is then the whole load above, and the cantilever moment is its moment about that anchor.'));
  }
  if (wall.stages.some((stage) => stage.toe)) {
    const some = wall.stages.some((stage) => stage.atToe);
    body += given(tx(`Auch unter dem Fussauflager biegt sich die Wand: Dort hält der Boden die Kraft B. ${some ? 'Ist das Moment dort grösser als im Träger, steht es in der Tabelle (z tiefer als z_F).' : 'Dieses Moment ist hier in keinem Zustand grösser als das im Träger.'}`,
      `The wall also bends below the toe support, where the soil holds the force B. ${some ? 'If the moment there is larger than in the beam, it is the one in the table (z deeper than z_F).' : 'Here this moment is not larger than the one in the beam in any stage.'}`));
    // der grösste Wert dort mit Rechnung (Entscheid des Nutzers 25.12.2026, Lesertest: 87.39 gegen 88.94 stand nirgends). Ist er das
    // grösste Moment der Wand, steht die Rechnung im Schritt „Massgebende Kräfte und Moment“
    const deep = wall.stages.filter((stage) => stage.toe && stage.toe.M < -1e-9).reduce((a, b) => (!a || b.toe.M < a.toe.M - 1e-9 ? b : a), null);
    if (deep && !wall.Mstage.atToe) body += toeMomentText(ctx, wall, { ...deep, M: deep.toe.M, Mz: deep.toe.z }, true);
  }
  const pre = wall.stages.find((stage) => stage.kind === 'cantilever');
  if (pre) {
    // die beiden Anteile des Moments um diese Tiefe: Druck von hinten und Erdwiderstand (beide mit ihren Beiwerten)
    const back = wall.gammaG * (loadMoment(clipLoads(pre.pressures.active, 0, pre.Mz), pre.Mz) + loadMoment(clipLoads(pre.pressures.water, 0, pre.Mz), pre.Mz));
    const front = loadMoment(clipLoads(pre.pressures.passive, 0, pre.Mz), pre.Mz) / PASSIVE_FACTOR;
    const [b, r] = [stepText(back, d), stepText(front, d)];
    const M = stepText(Math.abs(pre.M), d);
    const rel = relation(Number(b) - Number(r), M);
    const sign = rel.includes('approx') ? '≈' : '=';
    // bestimmt der Voraushub das Profil, stehen die Drücke in einer Tabelle, sonst nur die beiden Anteile (Rechenprüfung 26.12.2026)
    const most = wall.Mstage === pre && Math.abs(pre.M) > 1e-9;
    const gF = factored(wall) ? [', mal γ_G,', ', times γ_G,'] : ['', ''];
    const preMoments = most || !(Math.abs(pre.M) > 1e-9) ? ['', '']
      : [` Um diese Tiefe dreht der Druck von hinten${gF[0]} mit ${b} kNm/m, der Erdwiderstand durch ${plainNum(PASSIVE_FACTOR)} hält mit ${r} kNm/m dagegen: ${b} − ${r} ${sign} ${M} kNm/m (gerechnet mit der ungerundeten Tiefe).`, ` About this depth the pressure from behind${gF[1]} gives a moment of ${b} kNm/m, the passive resistance divided by ${plainNum(PASSIVE_FACTOR)} holds against it with ${r} kNm/m: ${b} − ${r} ${sign} ${M} kNm/m (calculated with the unrounded depth).`];
    if (!(Math.abs(pre.M) > 1e-9)) body += given(tx(`Voraushub: Die Wand steht als Kragwand im Boden. Bis h = ${length(pre.h, d)} m drückt der Boden nicht auf sie, die Kohäsion hält ihn: kein Moment.`, `Initial excavation: the wall stands in the soil as a cantilever. Down to h = ${length(pre.h, d)} m the soil does not press on it, the cohesion holds it: no moment.`));
    else body += given(tx(`Voraushub: Die Wand steht als Kragwand im Boden. Dort wirkt der gewöhnliche Erddruck ohne Umlagerung, dagegen der Erdwiderstand geteilt durch ${plainNum(PASSIVE_FACTOR)}. Das grösste Moment liegt dort, wo die Querkraft null ist (${fixed(pre.Mz, 2)} m unter OK Gelände).${preMoments[0]}`,
      `Initial excavation: the wall stands in the soil as a cantilever. The ordinary earth pressure without redistribution acts on it, resisted by the passive resistance divided by ${plainNum(PASSIVE_FACTOR)}. The largest moment is where the shear force is zero (${fixed(pre.Mz, 2)} m below ground level).${preMoments[1]}`));
    if (most) body += given(tx(`Momente um die Tiefe z = ${fixed(pre.Mz, Math.max(2, d))} m aus allem darüber:`, `Moments about the depth z = ${fixed(pre.Mz, Math.max(2, d))} m from everything above it:`)) + preTurn(ctx, wall, pre, pre.Mz, 'z', (back1, front1) => `<div>${eq(`|M| = ${back1.tex} - ${front1.tex} = ${hold(back1.num)} - ${front1.num} ${relation(back1.value - front1.value, M)} ${M}${unit('kNm/m')}`)}</div>`);
  }
  if (ctx.explain && n > 1) {
    body += why(tx('Warum ist ein früherer Zustand oft schlimmer?', 'Why is an earlier stage often worse?'), [
      tx('Vor dem Setzen des nächsten Ankers ist das unterste Feld am längsten: Der letzte Anker und der Fuss tragen allein, was später drei Stützen teilen.',
        'Before the next anchor is installed the lowest span is longest: the last anchor and the toe carry alone what three supports share later.'),
    ]);
  }
  addStep(ctx, L('Alle Bauzustände', 'All construction stages'), body);
}

// Voraushub: Drücke von OK Gelände bis to mit ihren Momenten um diese Tiefe; line baut daraus die Zeile. Druck von hinten (back)
// mit γ_G, Erdwiderstand (front) durch 1.5
function preTurn(ctx, wall, stage, to, about, line) {
  const d = ctx.d;
  const [mEp, mEa, mW] = [stage.pressures.passive, stage.pressures.active, stage.pressures.water].map((segs) => stepText(loadMoment(clipLoads(segs, 0, to), to), d));
  const water = clipLoads(stage.pressures.water, 0, to).length > 0;
  const g = factorText(wall.gammaG);
  const F = plainNum(PASSIVE_FACTOR);
  const back = { tex: `\\gamma_G \\cdot ${water ? `(M_{Eah} + M_{\\text{${L('Wasser', 'water')}}})` : 'M_{Eah}'}`, num: `${g} \\cdot ${water ? `(${mEa} + ${mW})` : mEa}`, value: Number(g) * (Number(mEa) + (water ? Number(mW) : 0)) };
  const front = { tex: `\\dfrac{M_{Eph}}{${F}}`, num: `\\dfrac{${mEp}}{${F}}`, value: Number(mEp) / PASSIVE_FACTOR };
  return toeTable(ctx, wall, stage, 0, to, 'M', about) + line(back, front);
}

// Rechnung zum grössten Moment: Ankerkräfte oberhalb mal Abstand, minus das Moment der Last oberhalb. Gerechnet in der
// gezeigten Tiefe (am grössten Feldmoment ist die Querkraft null, die Rundung der Tiefe ändert M darum kaum)
function momentText(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const stage = wall.Mstage;
  if (stage.kind !== 'beam') return given(tx(`Das grösste Moment gibt der Voraushub (Rechnung im Schritt „${L('Alle Bauzustände', 'All construction stages')}“).`, `The initial excavation gives the largest moment (calculation in step “${L('Alle Bauzustände', 'All construction stages')}”).`));
  if (stage.atToe) return toeMomentText(ctx, wall, stage);
  const above = stage.anchors.filter((a) => !a.slack && a.z < stage.Mz - 1e-9);
  const support = stage.anchors.find((a) => Math.abs(a.z - stage.Mz) < 1e-9);
  const z = support ? length(support.z, d) : fixed(stage.Mz, Math.max(2, d));
  const ML = stepText(loadMoment(stage.loads, Number(z)), d);
  const list = above.map((a) => ({ A: stepText(a.A, d), z: length(a.z, d) }));
  const calc = list.reduce((sum, a) => sum + Number(a.A) * (Number(z) - Number(a.z)), 0) - Number(ML);
  const shown = stepText(stage.M, d);
  const cut = Math.abs(stage.Mz - Number(z)) > 1e-9 ? ['; z gerundet', '; z rounded'] : ['', ''];
  return given(tx(`Grösstes Moment: ${fullName(stage)}, in der Tiefe z = ${z} m${support ? '' : ` (dort ist die Querkraft null${cut[0]})`}. Ankerkräfte darüber mal ihren Abstand, minus das Moment M_L der Last darüber.`,
    `Largest moment: ${fullName(stage)}, at the depth z = ${z} m${support ? '' : ` (the shear force is zero there${cut[1]})`}. Anchor forces above times their distance, minus the moment M_L of the load above.`))
    + loadTable(ctx, wall, stage, Number(z), 'z')
    + eq(`M = ${list.length ? '\\sum A_i \\cdot (z - z_i) - ' : '-'}M_L = ${list.map((a) => hold(`${a.A} \\cdot (${z} - ${a.z})`)).join(' + ')}${list.length ? ' - ' : '-'}${ML} ${relation(calc, shown)} ${shown}${unit('kNm/m')}`);
}

// Grösstes Moment unter dem Fussauflager: Erdwiderstand gegen Druck von hinten und Fusskraft, alles zwischen z_F und z
function toeMomentText(ctx, wall, stage, there = false) {
  const d = ctx.d;
  const z = fixed(stage.Mz, Math.max(2, d));
  const zF = stepText(stage.zFoot, d);
  const B = stepText(stage.B, d);
  const part = (segs) => loadMoment(clipLoads(segs, stage.zFoot, stage.Mz), stage.Mz);
  const [mEp, mEa, mW] = [stage.pressures.passive, stage.pressures.active, stage.pressures.water].map((segs) => stepText(part(segs), d));
  const water = stage.w > 1e-9;
  const g = factorText(wall.gammaG);
  const F = plainNum(PASSIVE_FACTOR);
  const Mw = `M_{\\text{${L('Wasser', 'water')}}}`;
  const shown = stepText(stage.M, d);
  const calc = Number(mEp) / PASSIVE_FACTOR - Number(g) * (Number(mEa) + (water ? Number(mW) : 0)) - Number(B) * (Number(z) - Number(zF));
  const line = eq(`M = \\dfrac{M_{Eph}}{${F}} - ${hold(`\\gamma_G \\cdot ${water ? `(M_{Eah} + ${Mw})` : 'M_{Eah}'}`)} - ${hold('B \\cdot (z - z_F)')} = ${hold(`\\dfrac{${mEp}}{${F}}`)} - ${hold(`${g} \\cdot ${water ? `(${mEa} + ${mW})` : mEa}`)} - ${hold(`${B} \\cdot (${z} - ${zF})`)} ${relation(calc, shown)} ${shown}${unit('kNm/m')}`);
  // Nebenrechnung (there): im eigenen Rahmen, sonst nähme die Übersicht sie als Ergebnis des Schritts neben den Titel
  // (shared/step-list.js: ein Schritt ohne Ergebnis zeigt dort seine Formeln)
  return given(there
    ? tx(`Grösster Wert dort: ${fixed(Math.abs(stage.M), d)}\u00a0kNm/m (${fullName(stage)}), in der Tiefe z = ${z}\u00a0m. Dort ist die Querkraft null. Momente um diese Tiefe aus allem unter z_F = ${zF}\u00a0m:`,
      `Largest value there: ${fixed(Math.abs(stage.M), d)}\u00a0kNm/m (${fullName(stage)}), at the depth z = ${z} m. The shear force is zero there. Moments about this depth from everything below z_F = ${zF} m:`)
    : tx(`Grösstes Moment: ${fullName(stage)}, unter dem Fussauflager in der Tiefe z = ${z}\u00a0m. Dort hält der Boden die Fusskraft B, und die Querkraft ist null. Momente um diese Tiefe aus allem unter z_F = ${zF}\u00a0m:`,
      `Largest moment: ${fullName(stage)}, below the toe support at the depth z = ${z} m. There the soil holds the toe force B and the shear force is zero. Moments about this depth from everything below z_F = ${zF} m:`))
    + toeTable(ctx, wall, stage, stage.zFoot, stage.Mz, 'M', 'z')
    + (there ? `<div>${line}</div>` : line);
}

function resultStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  let body = note(!alone(wall) ? tx('Aus allen Bauzuständen zählt je Ankerlage und für das Moment der grösste Wert.', 'From all construction stages the largest value counts for each anchor level and for the moment.')
    : wall.finals.length > 1 ? tx('Aus beiden Lastfiguren zählt je Ankerlage und für das Moment der grössere Wert.', 'From both pressure diagrams the larger value counts for each anchor level and for the moment.')
    : tx('Es zählen die Werte des Endzustands.', 'The values of the final stage count.'));
  body += table([[escapeHtml(L('Ankerlage', 'Anchor level')), false], ['z [m]'], [escapeHtml(L('grösste Ankerkraft [kN/m]', 'largest anchor force [kN/m]'))], [escapeHtml(L('aus', 'from')), false]],
    wall.maxA.map((a) => `<tr>${cellHtml(a.nr, false)}${cellHtml(length(a.z, d))}${cellHtml(`<strong>${fixed(a.A, d)}</strong>`)}${cellHtml(escapeHtml(a.A > 1e-9 ? fullName(a.stage) : L('trägt in keinem Zustand mit', 'carries no load in any stage')), false)}</tr>`));
  if (wall.maxA.length > 1) body += res(`A_{\\max} = \\max(${wall.maxA.map((a) => fixed(a.A, d)).join(',\\ ')}) = ${underlined(`${fixed(wall.A, d)}${unit('kN/m')}`)}`);
  else body += res(`A_{\\max} = ${underlined(`${fixed(wall.A, d)}${unit('kN/m')}`)}`);
  body += momentText(ctx, sheet);
  body += sk('M', res(`M_{\\max} = ${underlined(`${fixed(wall.M, d)}${unit('kNm/m')}`)}`));
  const field = wall.Msigned > 0;
  const [spotDe, spotEn] = wall.Mstage.kind === 'cantilever' ? ['Kragwand', 'cantilever'] : wall.Mstage.atToe ? ['unter dem Fussauflager', 'below the toe support'] : field ? ['im Feld', 'in the span'] : ['über einem Anker', 'at an anchor'];
  body += given(tx(`M_max: ${fullName(wall.Mstage)}, ${spotDe} in ${fixed(wall.Mz, 2)} m Tiefe.${wall.Msigned < 0 ? ' Das Vorzeichen zeigt nur, auf welcher Seite Zug ist; für das Profil zählt der Betrag.' : ''}`, `M_max: ${fullName(wall.Mstage)}, ${spotEn} at a depth of ${fixed(wall.Mz, 2)} m.${wall.Msigned < 0 ? ' The sign only shows which side is in tension; the magnitude counts for the section.' : ''}`));
  body += given(tx('Die Ankerkräfte sind waagrecht und gelten je Meter Wand. Für einen Anker mal Abstand der Anker, bei geneigten Ankern geteilt durch den Kosinus der Neigung.',
    'The anchor forces are horizontal and per metre of wall. For one anchor multiply by the anchor spacing, for inclined anchors divide by the cosine of the inclination.'));
  if (wall.other) {
    const where = wall.other.foot === 'zero' ? L('im Lastnullpunkt', 'at the point of zero load') : L('in der Sohle', 'at the base');
    const also = alone(wall) ? [' und allen Bauzuständen', ' and all construction stages'] : ['', ''];
    // woher diese Zahlen kommen: Sie stehen sonst nirgends auf dem Blatt (Rechenprüfung 26.12.2026)
    const other = wall.other;
    const depth = !finite(other.Treq) || !other.by ? ['', '']
      : other.by === 'cantilever' ? ['die Tiefe bestimmt dort der Voraushub', 'the depth is determined by the initial excavation there']
        : other.foot === 'sole' ? ['die Tiefe dort aus dem Gleichgewicht der Kräfte, ohne den Zuschlag von 20 %', 'the depth there from the equilibrium of forces, without the extra 20 %']
          : ['die Tiefe dort aus dem Gleichgewicht der Momente, mit 20 % Zuschlag', 'the depth there from the equilibrium of moments, with 20 % extra'];
    const values = alone(wall) ? [`Aushub je ${length(wall.overdig, d)} m unter die nächste Ankerlage`, `each excavation ${length(wall.overdig, d)} m below the next anchor level`] : ['grösste Werte aller Bauzustände', 'largest values of all construction stages'];
    const how = [0, 1].map((i) => ` (${[values[i], depth[i]].filter(Boolean).join('; ')})`);
    const equal = (pairs, show) => pairs.every(([x, y]) => (finite(x) ? show(x, d) : '') === (finite(y) ? show(y, d) : '')); // so, wie sie dastehen
    // liegt der Lastnullpunkt überall schon in der Sohle, ist es dasselbe Auflager
    const sameFoot = wall.foot === 'zero' && wall.stages.every((stage) => stage.kind !== 'beam' || stage.u <= 1e-9);
    const matters = sameFoot
      ? ['Der Lastnullpunkt liegt hier in jedem Zustand schon in der Sohle, darum sind die Ankerkräfte gleich; das Moment unter dem Fussauflager ist beim Auflager in der Sohle nicht gerechnet.', 'Here the point of zero load is at the base in every stage, so the anchor forces are the same; the moment below the toe support is not calculated for the support at the base.']
      : equal([[other.A, Math.max(...wall.maxA.map((a) => a.A))], [other.M, wall.M]], fixed) && equal([[other.Treq, wall.Treq]], fixedUp)
        ? equal(other.all.map((value, i) => [value, wall.maxA[i].A]), fixed)
          ? ['Diese Annahme ändert hier nichts an den massgebenden Werten.', 'Here this assumption does not change the governing values.']
          : ['Diese Werte bleiben gleich, einzelne Anker bekommen aber eine andere Kraft.', 'These values stay the same, but some anchors get a different force.']
        : ['So viel macht diese Annahme aus.', 'This is how much the assumption matters.'];
    body += given(tx(`Zum Vergleich: Mit dem Fussauflager ${where}${also[0]} wären es ${fixed(wall.other.A, d)} kN/m und ${fixed(wall.other.M, d)} kNm/m${finite(wall.other.Treq) ? ` bei einer Einbindetiefe von ${fixedUp(wall.other.Treq, d)} m` : ''}${how[0]}. ${matters[0]}`, `For comparison: with the toe support ${where}${also[1]} it would be ${fixed(wall.other.A, d)} kN/m and ${fixed(wall.other.M, d)} kNm/m${finite(wall.other.Treq) ? ` with an embedment depth of ${fixedUp(wall.other.Treq, d)} m` : ''}${how[1]}. ${matters[1]}`));
  }
  if (ctx.explain) {
    body += why(tx('Warum gelten die Kräfte je Meter Wand?', 'Why are the forces per metre of wall?'), [
      tx('Gerechnet ist ein Streifen der Wand von 1 m Breite. Stehen die Anker weiter auseinander, trägt jeder den Druck auf seinen ganzen Abstand.',
        'The calculation covers a strip of the wall 1 m wide. If the anchors are further apart, each one carries the pressure over its whole spacing.'),
    ]);
  }
  addStep(ctx, L('Massgebende Kräfte und Moment', 'Governing forces and moment'), body);
  sketchLast(ctx, 'wallMoment', data(ctx, sheet));
}

// Drücke unter dem Fussauflager bis to, je gerade Strecke eine Zeile, mit Kraft (F) bzw. Moment um to (M; Zeichen about)
function toeTable(ctx, wall, stage, from, to, kind, about = 'z_0') {
  const d = ctx.d;
  // Auf die Formeln im Schritt „Lastfigur“ verweist der Satz nur, wenn sie dort stehen; Kohäsion und Mindesterddruck nennt er selbst
  const end = wall.final;
  const [shownDe, shownEn] = wall.foot === 'zero' && end.u > 1e-9 && evenAt(wall, end) ? [' wie im Schritt „Lastfigur im Endzustand“', ' as in the step “Apparent earth pressure diagram in the final stage”'] : ['', ''];
  const within = (p) => p.top < to - 1e-9 && p.bottom > from + 1e-9;
  const [cb, cf] = [stage.pressures.ep.active.parts, stage.pressures.ep.passive.parts].map((parts) => parts.some((p) => p.c > 0 && within(p)));
  const minimum = activeLoads(stage.pressures.ep).filter((s) => s.min && s.z0 < to - 1e-9 && s.z1 > from + 1e-9);
  const least = minimum.length > 0;
  const byMin = (segs, s) => segs === stage.pressures.active && minimum.some((q) => q.z0 < s.z0 + 1e-9 && q.z1 > s.z1 - 1e-9);
  const [cDe, cEn] = [['hinten', 'vorne'], ['behind', 'in front']].map(([b, f]) => (cb || cf ? `, ${L('mit Kohäsion', 'with cohesion')} ${[cb && `− 2 · c · √K_ah ${b}`, cf && `+ 2 · c · √K_ph ${f}`].filter(Boolean).join(L(' und ', ' and '))}` : ''));
  // wechselt der massgebende Druck in dieser Tabelle, steht dabei, woher die Tiefe kommt
  const turn = least ? stage.pressures.ep.active.parts.find((p) => p.cutBelow === 'min' && p.bottom > from + 1e-9 && p.bottom < to - 1e-9) : null;
  const at = turn ? [stepText(turn.bottom, d), fixed(svAt(turn, turn.bottom), Math.max(2, d))] : null;
  const [minDe, minEn] = least ? [`, hinten mindestens der Mindesterddruck (φ = 40° ohne Kohäsion, Zeilen „Mindest“)`, `, behind at least the minimum earth pressure (φ = 40° without cohesion, rows “minimum”)`] : ['', ''];
  const change = at ? given(tx(`Ab ${at[0]} m ist hinten der Druck mit Kohäsion grösser als der Mindesterddruck. Dort ist σ_v = 2 · c · √K_ah/(K_ah − K_ah,min) = ${at[1]} kN/m².`, `From ${at[0]} m on, the pressure with cohesion behind the wall is larger than the minimum earth pressure. There σ_v = 2 · c · √K_ah/(K_ah − K_ah,min) = ${at[1]} kN/m².`)) : '';
  const Z = (z) => (Math.abs(z - stage.h) < 1e-9 ? length(z, d) : stepText(z, d));
  const rows = [];
  for (const [name, segs] of [['e<sub>ph</sub>', stage.pressures.passive], ['e<sub>ah</sub>', stage.pressures.active], ['w', stage.pressures.water]]) {
    const parts = clipLoads(segs, from, to);
    if (!parts.length) continue;
    const value = (list) => stepText(kind === 'M' ? loadMoment(list, to) : loadForce(list), d);
    parts.forEach((s) => rows.push(`<tr>${cellHtml(byMin(segs, s) ? `${name}, ${escapeHtml(L('Mindest', 'minimum'))}` : name, false)}${cellHtml(`${Z(s.z0)}\u00a0–\u00a0${Z(s.z1)}`)}${cellHtml(stepText(s.p0, d))}${cellHtml(stepText(s.p1, d))}${cellHtml(value([s]))}</tr>`));
    if (parts.length > 1) rows.push(`<tr>${cellHtml(`Σ ${name}`, false)}${cellHtml('')}${cellHtml('')}${cellHtml('')}${cellHtml(`<strong>${value(parts)}</strong>`)}</tr>`);
  }
  const last = kind === 'M' ? tx(`Moment um ${about} [kNm/m]`, `Moment about ${about} [kNm/m]`) : escapeHtml(L('Kraft [kN/m]', 'Force [kN/m]'));
  return table([[escapeHtml(L('Druck', 'Pressure')), false], [escapeHtml(L('Tiefe [m]', 'Depth [m]'))], [escapeHtml(L('oben [kN/m²]', 'top [kN/m²]'))], [escapeHtml(L('unten [kN/m²]', 'bottom [kN/m²]'))], [last]], rows)
    + given(kind === 'M'
      ? tx(`Drücke${shownDe} aus Beiwert mal senkrechter Spannung${cDe}${minDe}, ohne die Faktoren. Moment: Rechteck und Dreieck jeder Zeile, je Kraft mal Abstand ihres Schwerpunkts von ${about}; gerechnet mit ungerundeten Tiefen.`,
        `Pressures${shownEn} from coefficient times vertical stress${cEn}${minEn}, without the factors. Moment: rectangle and triangle of each row, force times distance of its centroid from ${about}; calculated with unrounded depths.`)
      : tx(`Drücke aus Beiwert mal senkrechter Spannung${cDe}${minDe}, ohne die Faktoren; gerechnet mit ungerundeten Tiefen.`, `Pressures from coefficient times vertical stress${cEn}${minEn}, without the factors; calculated with unrounded depths.`))
    + change;
}

// Tiefe des Wandfusses je Bauzustand: warum gerade dieser Zustand T_erf bestimmt (Entscheid des Nutzers 25.12.2026, Lesertest)
function stageDepths(ctx, wall, worst) {
  const d = ctx.d;
  const list = wall.stages.filter((stage) => finite(stage.Dreq));
  if (list.length < 2) return '';
  const rows = list.map((stage) => `<tr>${cellHtml(escapeHtml(stage.nr === 0 ? L('0 (Voraushub)', '0 (initial excavation)') : `${stage.nr}, ${figureName(stage.figure)}`), false)}${cellHtml(length(stage.h, d))}${cellHtml(stepText(stage.Dreq - stage.h, d))}${cellHtml(strong(stepText(stage.Dreq, d), stage === worst))}</tr>`);
  // Regel für t in jeder Zeile; beim Voraushub zählt sein eigener Drehpunkt (Rechenprüfung 26.12.2026)
  const k = plainNum(TOE_FACTOR);
  const pre = list.some((stage) => stage.kind === 'cantilever');
  const how = wall.foot === 'zero'
    ? [`t = ${k} · (z_0 − h)${pre ? '; beim Voraushub ist z_0 die Tiefe, in der das Moment der Kragwand wieder null ist' : ''}`, `t = ${k} · (z_0 − h)${pre ? '; for the initial excavation z_0 is the depth where the moment of the cantilever is zero again' : ''}`]
    : [`t = z_0 − h${pre ? `, beim Voraushub ${k} · (z_0 − h) mit der Tiefe z_0, in der das Moment der Kragwand wieder null ist` : ''}`, `t = z_0 − h${pre ? `, for the initial excavation ${k} · (z_0 − h) with the depth z_0 where the moment of the cantilever is zero again` : ''}`];
  return given(tx(
    `So tief muss der Wandfuss in jedem Bauzustand reichen, unter OK Gelände gemessen: h + t, mit t unter der Aushubsohle des Zustands (${how[0]}). Der tiefste (fett) bestimmt ${tq()}.`,
    `This is how deep the wall toe must reach in each stage, measured below ground level: h + t, with t below the excavation level of the stage (${how[1]}). The deepest (bold) determines ${tq()}.`,
  )) + table([[escapeHtml(L('Bauzustand', 'Stage')), false], ['h [m]'], ['t [m]'], ['h + t [m]']], rows);
}
const tq = () => `T_${subReq()}`;

// Einbindetiefe: In welcher Tiefe hält der Boden das Fussauflager des schlimmsten Zustands?
export function footStep(ctx, sheet) {
  const wall = sheet.beam;
  const d = ctx.d;
  const erf = subReq();
  const stage = wall.TreqStage;
  if (!stage || alone(wall)) return;
  if (!finite(wall.Treq)) return;
  const title = L('Einbindetiefe für das Fussauflager', 'Embedment depth for the toe support');
  const H = length(sheet.H, d);
  let body = '';
  if (stage.kind === 'cantilever') {
    const t0 = stage.zTurn - stage.h;
    body += given(tx(`Massgebend: Voraushub (h = ${length(stage.h, d)} m). Für ihn muss die Wand am tiefsten in den Boden: ohne Anker steht sie als Kragwand.`, `Governing: initial excavation (h = ${length(stage.h, d)} m). It needs the deepest embedment: without an anchor the wall stands as a cantilever.`));
    if (t0 > 1e-9) {
      const z0 = stepText(stage.zTurn, d);
      body += given(tx(`Durch Probieren gefunden: In der Tiefe z_0 = ${z0} m unter OK Gelände heben sich die Momente auf, das Moment ist dort wieder null. Die Momente um diesen Punkt aus allem darüber:`, `Found by trial: at the depth z_0 = ${z0} m below ground level the moments cancel out, the moment is zero again there. The moments about this point from everything above it:`));
      body += preTurn(ctx, wall, stage, stage.zTurn, 'z_0', (back, front) => {
        const [MR, MS] = [loadMoment(clipLoads(stage.pressures.passive, 0, stage.zTurn), stage.zTurn) / PASSIVE_FACTOR, wall.gammaG * (loadMoment(clipLoads(stage.pressures.active, 0, stage.zTurn), stage.zTurn) + loadMoment(clipLoads(stage.pressures.water, 0, stage.zTurn), stage.zTurn))];
        const [r, s] = [stepText(MR, d), stepText(MS, d)];
        return eq(`M_R = ${front.tex} = ${front.num} ${relation(front.value, r)} ${r}${unit('kNm/m')}`) + eq(`M_S = ${back.tex} = ${hold(back.num)} ${relation(back.value, s)} ${s}${unit('kNm/m')}`)
          + given(tx(`Kontrolle: M_R = M_S = ${s}\u00a0kNm/m${checkText({ sumLoad: MR, sumReact: MS })}`, `Check: M_R = M_S = ${s}\u00a0kNm/m${checkText({ sumLoad: MR, sumReact: MS })}`));
      });
      body += eq(`t_0 = z_0 - h = ${hold(`${z0} - ${length(stage.h, d)}`)} ${relation(Number(z0) - Number(length(stage.h, d)), stepText(t0, d))} ${stepText(t0, d)}${unit('m')}`);
    }
    body += eq(`t = 1.2 \\cdot t_0 = 1.2 \\cdot ${stepText(t0, d)} ${relation(1.2 * Number(stepText(t0, d)), stepText(stage.Dreq - stage.h, d))} ${stepText(stage.Dreq - stage.h, d)}${unit('m')}`);
    body += given(tx('20 % mehr für die Ersatzkraft am Fuss.', '20 % more for the equivalent force at the toe.'));
  } else {
    const s = stage.support;
    const water = stage.w > 1e-9;
    const g = factorText(wall.gammaG);
    const F = plainNum(PASSIVE_FACTOR);
    const zero = wall.foot === 'zero';
    const Ww = `W_{\\text{${L('Wasser', 'water')}}}`;
    const Mw = `M_{\\text{${L('Wasser', 'water')}}}`;
    // in jeder Stufe sichtbar, mit der Fusskraft, die unten weiterrechnet (Rechenprüfung 26.12.2026)
    const what = `${fullName(stage)} (h = ${length(stage.h, d)} m${s.B > 1e-9 ? `, B = ${stepText(s.B, d)} kN/m` : ''})`;
    const z0 = stepText(s.D0, d);
    const zF = stepText(stage.zFoot, d);
    const B = stepText(s.B, d);
    if (zero) {
      body += note(tx(
        `Das Fussauflager gibt es nur, wenn der Boden darunter es hält. Gesucht ist die Tiefe z_0, für die sich die Momente aus Fusskraft B, Druck von hinten und Erdwiderstand (geteilt durch ${F}) aufheben.`,
        `The toe support only exists if the soil below holds it. Wanted is the depth z_0 for which the moments of the toe force B, the pressure from behind and the passive resistance (divided by ${F}) cancel out.`,
      ));
      body += given(tx(`Massgebend: ${what}, er braucht den tiefsten Wandfuss.`, `Governing: ${what}, it needs the deepest wall toe.`));
      if (s.B > 1e-9) {
        body += given(tx(`Durch Probieren gefunden: In der Tiefe z_0 = ${z0} m unter OK Gelände ist das haltende Moment M_R so gross wie das treibende M_S. Die Momente um diesen Punkt, aus allem unter z_F = ${zF} m:`, `Found by trial: at the depth z_0 = ${z0} m below ground level the resisting moment M_R equals the driving moment M_S. The moments about this point from everything below z_F = ${zF} m:`));
        body += toeTable(ctx, wall, stage, stage.zFoot, s.D0, 'M');
        const mEp = stepText(s.mEp, d);
        const MR = stepText(s.MR, d);
        const MS = stepText(s.MS, d);
        const arm = Number(z0) - Number(zF);
        const inner = water ? `(${stepText(s.mEa, d)} + ${stepText(s.mW, d)})` : stepText(s.mEa, d);
        const calc = s.arm > 0 ? Number(B) * arm + Number(g) * (Number(stepText(s.mEa, d)) + (water ? Number(stepText(s.mW, d)) : 0)) : NaN;
        body += sk('R', eq(`M_R = \\dfrac{M_{Eph}}{${F}} = \\dfrac{${mEp}}{${F}} ${relation(Number(mEp) / PASSIVE_FACTOR, MR)} ${MR}${unit('kNm/m')}`));
        body += sk('S B', eq(`M_S = B \\cdot (z_0 - z_F) + \\gamma_G \\cdot ${water ? `(M_{Eah} + ${Mw})` : 'M_{Eah}'} = ${hold(`${B} \\cdot (${z0} - ${zF})`)} + ${hold(`${g} \\cdot ${inner}`)} ${relation(calc, MS)} ${MS}${unit('kNm/m')}`));
        body += sk('R S', given(tx(`Kontrolle: M_R = M_S = ${MS}\u00a0kNm/m${checkText({ sumLoad: s.MR, sumReact: s.MS })}`, `Check: M_R = M_S = ${MS}\u00a0kNm/m${checkText({ sumLoad: s.MR, sumReact: s.MS })}`)));
      } else body += given(tx('In diesem Zustand drückt die Wand am Fuss nicht gegen den Boden (B nicht positiv): Es genügt die Tiefe bis zum Lastnullpunkt, z_0 = z_F.', 'In this stage the wall does not press against the soil at the toe (B not positive): the depth down to the point of zero load is enough, z_0 = z_F.'));
      const t0 = stepText(s.D0 - stage.h, d);
      const tt = stepText(stage.Dreq - stage.h, d);
      body += sk('t', eq(`t_0 = z_0 - h = ${hold(`${z0} - ${length(stage.h, d)}`)} ${relation(Number(z0) - Number(length(stage.h, d)), t0)} ${t0}${unit('m')}`));
      body += sk('t', eq(`t = ${plainNum(TOE_FACTOR)} \\cdot t_0 = ${hold(`${plainNum(TOE_FACTOR)} \\cdot ${t0}`)} ${relation(TOE_FACTOR * Number(t0), tt)} ${tt}${unit('m')}`));
      body += given(tx('20 % mehr für die Ersatzkraft am Wandfuss (vereinfachtes Verfahren nach Blum).', '20 % more for the equivalent force at the wall toe (simplified method after Blum).'));
    } else {
      body += note(tx(
        `Das Fussauflager gibt es nur, wenn der Boden vor der Wand es hält: Der Erdwiderstand unter der Sohle, geteilt durch ${F}, muss die Kraft B und den Druck von hinten aufnehmen.`,
        `The toe support only exists if the soil in front of the wall holds it: the passive resistance below the base, divided by ${F}, must take the force B and the pressure from behind.`,
      ));
      body += given(tx(`Massgebend: ${what}, er braucht den tiefsten Wandfuss.`, `Governing: ${what}, it needs the deepest wall toe.`));
      body += given(tx(`Durch Probieren gefunden: In der Tiefe z_0 = ${z0} m unter OK Gelände ist die haltende Kraft R gerade so gross wie die treibende S. Kräfte von der Sohle bis dorthin:`, `Found by trial: at the depth z_0 = ${z0} m below ground level the resisting force R just equals the driving force S. Forces from the base down to there:`));
      body += toeTable(ctx, wall, stage, stage.zFoot, s.D0, 'F');
      // eigener Name: E_ah ist der Druck bis zur Sohle (255.19 und 173.50 hiessen gleich; Entscheid 25.12.2026)
      body += given(tx('E_ah,F: aktiver Erddruck unter der Sohle, die Summe der Zeilen e_ah. E_ah ohne F reicht nur bis zur Sohle.', 'E_ah,F: active earth pressure below the base, the sum of the rows e_ah. E_ah without F only reaches down to the base.'));
      const Ep = stepText(s.Ep, d);
      const R = stepText(s.R, d);
      const S = stepText(s.S, d);
      body += sk('R', eq(`R = \\dfrac{E_{ph}}{${F}} = \\dfrac{${Ep}}{${F}} ${relation(Number(Ep) / PASSIVE_FACTOR, R)} ${R}${unit('kN/m')}`));
      const inner = water ? `(${stepText(s.Ea, d)} + ${stepText(s.W, d)})` : stepText(s.Ea, d);
      const calc = Number(B) + Number(g) * (Number(stepText(s.Ea, d)) + (water ? Number(stepText(s.W, d)) : 0));
      body += sk('S B', eq(`S = B + \\gamma_G \\cdot ${water ? `(E_{ah,F} + ${Ww})` : 'E_{ah,F}'} = ${hold(`${B} + ${g} \\cdot ${inner}`)} ${relation(calc, S)} ${S}${unit('kN/m')}`));
      if (s.B > 1e-9) body += sk('R S', given(tx(`Kontrolle: R = S = ${S}\u00a0kN/m${checkText({ sumLoad: s.R, sumReact: s.S })}`, `Check: R = S = ${S}\u00a0kN/m${checkText({ sumLoad: s.R, sumReact: s.S })}`)));
    }
  }
  const D = stepText(stage.Dreq, d);
  const Tq = `T_{\\text{${erf}}}`;
  const last = (lhs, middle, calc) => sk('t', res(finalTex(ctx, lhs, middle, wall.Treq, 'm', calc, { up: true })));
  if (wall.Treq <= 0) body += last(Tq, '', NaN);
  else if (stage.kind === 'beam' && wall.foot !== 'zero') body += last(`${Tq} = z_0 - H`, `${D} - ${H}`, Number(D) - Number(H));
  else if (stage.last) body += last(`${Tq} = t`, '', NaN);
  else {
    const h = length(stage.h, d);
    const tt = stepText(stage.Dreq - stage.h, d);
    body += last(`${Tq} = h + t - H`, `${h} + ${tt} - ${H}`, Number(h) + Number(tt) - Number(H));
  }
  body += stageDepths(ctx, wall, stage);
  body += given(tx('Mindesttiefe für dieses Gleichgewicht. Geländebruch und tiefe Gleitfuge sind nicht untersucht; sie können mehr verlangen.', 'Minimum depth for this equilibrium. Overall stability and the lower failure plane are not examined; they may require more.'));
  if (ctx.explain && stage.kind === 'beam') {
    body += why(tx(`Warum wird der Erdwiderstand durch ${plainNum(PASSIVE_FACTOR)} geteilt?`, `Why is the passive resistance divided by ${plainNum(PASSIVE_FACTOR)}?`), [
      tx('Der volle Erdwiderstand entsteht erst, wenn sich die Wand deutlich gegen den Boden bewegt. Mit dem kleineren Wert bleibt diese Bewegung klein, und es gibt eine Reserve gegen das Nachgeben.',
        'The full passive resistance only develops once the wall moves noticeably against the soil. With the smaller value this movement stays small and there is a reserve against yielding.'),
    ]);
  }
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
