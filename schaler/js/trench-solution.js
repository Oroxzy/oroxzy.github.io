// Schaler – Grabenverbau: Lösungsweg, Kurzergebnis, Hinweise und Quellen (HTML-Strings, ohne DOM).
// Rechnung in trench.js; Reihenfolge: Erddruck → Wand → Longarine → Spriess → Grundbruch.
import { step, eq, res, note as noteRaw, given as givenRaw, underlined, unit, proofLine, why as whyRaw, relation } from '../shared/steps.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import './shared-lang.js';
import { LEHMANN, WALL_FAMILY_NAMES, sheetWord, walerLoad } from './trench.js';
const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
import { resultHtml, panel, subs } from './result-kit.js';
import { nm, docLabel, pageRef } from './catalog.js';
import { BOX_DOCS, BOX_STRUTS } from './trench-boxes.js';
import { STRUT_DOCS, channelRangeText, TIMBER, DIN4124_ROUND10, timberResistance } from './trench-struts.js';

// gezeigte Zahl als Wert, für relation(): „−3.41“ (echtes Minus) → −3.41
const sn = (s) => Number(String(s).replace(/[()]/g, '').replace('−', '-'));
// „=“ oder „≈“ im Fliesstext, je nachdem ob die gezeigten Zahlen aufgehen (RB6, wie relation() in den Formeln)
const rel = (calc, shown) => (relation(calc, shown) === '=' ? '=' : '≈');
const f = (v, d = 2) => fixed(v, d);
// Holzquerschnitt auf Englisch
const timberName = (n) => L(n, n.replace('Rundholz', 'Round timber').replace('Kantholz', 'Squared timber'));
const given = (html) => givenRaw(subs(html));
const note = (html) => noteRaw(subs(html));
const why = (summary, paragraphs) => whyRaw(summary, paragraphs.map((p) => (typeof p === 'string' ? subs(p) : p)));
const u = unit;
const cm3 = (mm3) => mm3 / 1000;
// Fusszeiger „erforderlich“ in den Formeln, auf Englisch „required“ (wie in den Kurzergebnissen)
const ERF = () => L('\\text{erf}', '\\text{req}');
const ZUL = () => L('\\text{zul}', '\\text{lim}');
// Zahl mit Vorzeichen als echtes Minus (Meldungen)
const fx = (v, d = 2) => f(v, d).replace(/^-/, '−');
const state = (eta) => (eta <= 1 + 1e-9 ? 'good' : 'bad'); // NaN und ∞: nicht erfüllt
// Wert knapp unter einer Grenze mit so vielen Stellen (2 … 4), dass er sichtbar kleiner ist: „F = 1.2996 < 1.30“
// statt „F = 1.30 < 1.30“ (Grundbruch knapp nicht erfüllt)
const fBelow = (v, lim) => {
  let d = 2;
  while (d < 4 && Math.round(v * 10 ** d) >= Math.round(lim * 10 ** d)) d++;
  return f(v, d);
};

// Einheiten je nach Wand: Dielen und Spundwand je m Wand, Rühlwand je Träger
const units = (r) => (r.soldier
  ? { q: 'kN/m', R: 'kN', M: 'kNm', W: 'cm^3', per: L('je Träger', 'per soldier pile'), Wtxt: 'cm³' }
  : { q: 'kN/m', R: 'kN/m', M: 'kNm/m', W: 'cm^3/m', per: L('je m Wand', 'per m of wall'), Wtxt: 'cm³/m' });

export const footName = (foot) => ({ free: L('frei (Kragarm bis zur Sohle)', 'free (cantilever down to the base)'), pinned: L('gelenkig an der Sohle gestützt', 'pinned at the base'), fixed: L('an der Sohle eingespannt', 'fixed at the base') }[foot]);
export const wallKindName = (t) => (t.wall === 'soldier' ? L('Rühlwand', 'Soldier pile wall') : L('Kanaldielen / Spundwand', 'Trench sheets / sheet piles'));
const wallFamilyName = (fam) => L(...(WALL_FAMILY_NAMES[fam] || [fam, fam]));
const levelText = (lv) => (lv.z < 0 ? L(`${f(-lv.z)} m über Gelände`, `${f(-lv.z)} m above ground`) : L(`${f(lv.z)} m unter Gelände`, `${f(lv.z)} m below ground`));
// Spriesse mit Zug (Warnungen „strutLift“ aus trench.js): „Lage A S2: R = −380.70 kN, Lage B S2: …“
// Rühlwand: kleinste Lagerkraft über alle Lagen der Träger (ungünstigste)
const liftList = (lifts, r) => lifts.map((x) => `${L('Lage', 'level')} ${x.level} S${x.strut}: R = ${fx(x.R)} kN`).join(', ') + (r.soldier ? L(', Träger in der ungünstigsten Lage', ', piles in the most unfavourable position') : '');
// Abhilfe bei Zug im Spriess: Spriesse anders verteilen, Kragarme kürzen (falls vorhanden)
const liftAdvice = (t) => L(`Spriesse anders verteilen${t.waler.cL > 0 || t.waler.cR > 0 ? ' oder die Kragarme der Longarine kürzen' : ''}.`, `Arrange the struts differently${t.waler.cL > 0 || t.waler.cR > 0 ? ' or shorten the waler cantilevers' : ''}.`);

// ---------- Lösungsweg ----------

export function trenchSolution(model, r, { explain = false } = {}) {
  const t = model.trench;
  const U = units(r);
  const parts = [];
  let n = 0;
  const add = (title, hint, body) => parts.push(step(++n, title, hint, body));

  // 1. Erddruckbeiwert
  if (t.kMode === 'phi') {
    add(L('Erddruckbeiwert', 'Earth pressure coefficient'), L('aktiver Erddruck, waagrechtes Gelände, senkrechte glatte Wand', 'active earth pressure, horizontal ground, vertical smooth wall'),
      given(L(`Reibungswinkel φ = ${f(t.phi, 1)}°`, `Friction angle φ = ${f(t.phi, 1)}°`))
      + res(`K_{ah} = \\tan^2\\left(45^\\circ - \\dfrac{\\varphi}{2}\\right) = \\tan^2\\left(45^\\circ - \\dfrac{${f(t.phi, 1)}^\\circ}{2}\\right) = ${underlined(f(r.Kah, 3))}`));
  }

  // 2. Erddruck nach Lehmann
  {
    let body = given(L(`Wichte γ = ${f(t.gamma, 1)} kN/m³, ${r.pit ? 'Tiefe der Baugrube' : 'Grabentiefe'} h = ${f(t.h)} m, Auflast p = ${f(t.p, 1)} kN/m²${t.kMode === 'k' ? `, K_ah = ${f(r.Kah, 3)} (gegeben)` : ''}`, `Unit weight γ = ${f(t.gamma, 1)} kN/m³, ${r.pit ? 'pit depth' : 'trench depth'} h = ${f(t.h)} m, surcharge p = ${f(t.p, 1)} kN/m²${t.kMode === 'k' ? `, K_ah = ${f(r.Kah, 3)} (given)` : ''}`));
    body += eq(`e_{ah} = (${LEHMANN.soil} \\cdot \\gamma \\cdot h + ${LEHMANN.load} \\cdot p) \\cdot K_{ah} = (${LEHMANN.soil} \\cdot ${f(t.gamma, 1)} \\cdot ${f(t.h)} + ${LEHMANN.load} \\cdot ${f(t.p, 1)}) \\cdot ${f(r.Kah, 3)}`);
    body += res(`e_{ah} = ${f(r.e1)} + ${f(r.e2)} ${relation(sn(f(r.e1)) + sn(f(r.e2)), f(r.eah))} ${underlined(`${f(r.eah)}${u('kN/m^2')}`)}`);
    body += note(L(`Rechteck von Gelände bis Sohle: E_ah = e_ah · h = ${f(r.eah)} · ${f(t.h)} ${rel(sn(f(r.eah)) * sn(f(t.h)), f(r.Eah))} ${f(r.Eah)} kN/m.`, `Rectangle from ground level to the base: E_ah = e_ah · h = ${f(r.eah)} · ${f(t.h)} ${rel(sn(f(r.eah)) * sn(f(t.h)), f(r.Eah))} ${f(r.Eah)} kN/m.`));
    if (r.pit) body += note(L('Einseitige Baugrube: gleiches Rechteck wie beim Graben. DIN 4124:1981, 9.3.3 nennt die Umlagerung in ein Rechteck nur für den Grabenverbau; die Lastfiguren für Baugrubenwände der EAB sind nicht frei zugänglich und darum nicht verwendet.', 'One-sided pit: the same rectangle as for a trench. DIN 4124:1981, 9.3.3 states the redistribution into a rectangle only for trench linings; the load figures for excavation walls in the EAB are not freely available and therefore not used.'));
    if (r.soldier) body += res(`q = e_{ah} \\cdot b_T = ${f(r.eah)} \\cdot ${f(t.post.spacing)} ${relation(sn(f(r.eah)) * sn(f(t.post.spacing)), f(r.q))} ${underlined(`${f(r.q)}${u('kN/m')}`)}`) + note(L('Einflussbreite b_T = Trägerabstand: Jeder Träger nimmt den Erddruck seines Wandstreifens auf.', 'Tributary width b_T = soldier pile spacing: each pile carries the earth pressure of its strip of wall.'));
    if (explain) body += why(L('Warum ein Rechteck?', 'Why a rectangle?'), [
      L('Ein gespriesster Verbau gibt oben kaum nach. Der Erddruck lagert sich deshalb zu den Abstützungen hin um: Statt des Dreiecks aus der klassischen Theorie wirkt über die ganze Tiefe ein etwa gleich grosser Druck (Lehmann 1942).', 'A braced lining hardly yields at the top. The earth pressure therefore redistributes towards the supports: instead of the triangle of classical theory, a roughly uniform pressure acts over the full depth (Lehmann 1942).'),
      L(`Beide Anteile sind das ${LEHMANN.load}-fache der klassischen Resultierenden: 0.5 · γ · h² · K_ah · ${LEHMANN.load} = ${LEHMANN.soil} · γ · h² · K_ah aus dem Boden, p · h · K_ah · ${LEHMANN.load} aus der Auflast, gleichmässig über h verteilt.`, `Both parts are ${LEHMANN.load} times the classical resultant: 0.5 · γ · h² · K_ah · ${LEHMANN.load} = ${LEHMANN.soil} · γ · h² · K_ah from the soil, p · h · K_ah · ${LEHMANN.load} from the surcharge, spread evenly over h.`),
    ]);
    add(L('Erddruck nach Lehmann', 'Earth pressure after Lehmann'), L('umgelagert zu einem Rechteck über die Tiefe h', 'redistributed into a rectangle over the depth h'), body);
  }

  // Verbaubox: Platten, Streben, Grundbruch
  if (r.box) {
    boxSteps(t, r, add);
    if (r.heave) add(...heaveStep(t, r));
    return parts.join('');
  }

  // 3. Wand als Durchlaufträger
  const w = r.wall;
  {
    const wallTitle = r.soldier ? L('Rühlwandträger', 'Soldier pile') : L(`Wand (${sheetWord(t).de})`, `Wall (${sheetWord(t).en})`);
    // Fuss frei mit der untersten Lage an der Sohle: kein Kragarm
    const toe = t.foot === 'free' && w.levels[w.levels.length - 1].z >= t.h - 1e-9 ? L('frei (unterste Lage an der Sohle)', 'free (lowest level at the base)') : footName(t.foot);
    let body = given(L(`Wand von ${f(t.top)} m über Gelände bis zur Sohle, Länge ${f(w.L)} m; Fuss ${toe}`, `Wall from ${f(t.top)} m above ground down to the base, length ${f(w.L)} m; toe ${toe}`));
    body += given(L(`Lager an den Longarinen: ${w.levels.map((lv) => `${lv.name} ${levelText(lv)}`).join(', ')}`, `Supports at the walers: ${w.levels.map((lv) => `${lv.name} ${levelText(lv)}`).join(', ')}`));
    body += given(L(`Last q = ${f(r.q)} kN/m ab Gelände bis zur Sohle${t.top > 0 ? ' (über Gelände unbelastet)' : ''}`, `Load q = ${f(r.q)} kN/m from ground level to the base${t.top > 0 ? ' (unloaded above ground)' : ''}`));
    for (const lv of w.levels) body += eq(`R_{${lv.name}} = ${f(lv.R)}${u(U.R)}`);
    if (w.foot) {
      body += eq(`R_{F} = ${f(w.foot.R)}${u(U.R)}${t.foot === 'fixed' ? `,\\qquad M_{F} = ${f(w.foot.M)}${u(U.M)}` : ''}`);
    }
    const sumR = w.levels.reduce((s, lv) => s + lv.R, 0) + (w.foot ? w.foot.R : 0);
    body += note(L(`Kontrolle: Σ R = ${f(sumR)} = q · h = ${f(r.q)} · ${f(t.h)} ${rel(sn(f(r.q)) * sn(f(t.h)), f(r.q * t.h))} ${f(r.q * t.h)} ${U.R}`, `Check: Σ R = ${f(sumR)} = q · h = ${f(r.q)} · ${f(t.h)} ${rel(sn(f(r.q)) * sn(f(t.h)), f(r.q * t.h))} ${f(r.q * t.h)} ${U.R}`));
    // Geneigter Spriess: erst diese Wand, dann die Gegenwand mit den tieferen Lagen; massgebend der grössere Wert
    const own = w.own ? { ...w.own, levels: w.levels } : { M: w.M, Mat: w.Mat, Vmax: w.Vmax, levels: w.levels };
    const momentNote = (x) => {
      const atLevel = x.levels.find((lv) => Math.abs(lv.s - x.Mat) < 1e-6);
      const where = atLevel ? L(` an Lage ${atLevel.name}`, ` at level ${atLevel.name}`) : w.foot && Math.abs(w.L - x.Mat) < 1e-6 ? L(' am Fuss', ' at the toe') : '';
      const depth = x.Mat - t.top;
      return note(L(`Grösstes Moment${where}, ${depth >= 0 ? `${f(depth)} m unter` : `${f(-depth)} m über`} Gelände. Grösste Querkraft V_max = ${f(x.Vmax)} ${U.R}. Durchlaufträger mit dem Weggrössenverfahren gerechnet (an den Knoten exakt).`, `Largest moment${where}, ${f(Math.abs(depth))} m ${depth >= 0 ? 'below' : 'above'} ground. Largest shear V_max = ${f(x.Vmax)} ${U.R}. Continuous beam solved with the displacement method (exact at the nodes).`));
    };
    if (w.opp) {
      const o = w.opp;
      const hw = r.waler.rec && Number.isFinite(r.waler.rec.h) ? r.waler.rec.h / 1000 : 0;
      const al = f(t.strut.alpha, 1);
      body += eq(`M = ${f(own.M)}${u(U.M)}`) + momentNote(own);
      body += given(L(`Gegenwand: Die Spriesse sind um α = ${al}° geneigt, ihr unteres Ende liegt dort um Δz tiefer (h_L = ${f(hw, 3)} m: Profilhöhe der Longarine). Gleicher Erddruck, gleicher Fuss`, `Opposite wall: the struts are inclined by α = ${al}°, their lower end lies Δz deeper there (h_L = ${f(hw, 3)} m: depth of the waler section). Same earth pressure, same toe`));
      body += eq(`\\Delta z = (b - 2 \\cdot h_L) \\cdot \\tan\\alpha = (${f(t.width)} - 2 \\cdot ${f(hw, 3)}) \\cdot \\tan ${al}^\\circ = ${f(o.drop)}${u('m')}`);
      body += given(L(`Lager an der Gegenwand: ${o.levels.map((lv) => `${lv.name} ${levelText(lv)}`).join(', ')}`, `Supports on the opposite wall: ${o.levels.map((lv) => `${lv.name} ${levelText(lv)}`).join(', ')}`));
      for (const lv of o.levels) body += eq(`R_{${lv.name},G} = ${f(lv.R)}${u(U.R)}`);
      if (o.foot) body += eq(`R_{F,G} = ${f(o.foot.R)}${u(U.R)}${t.foot === 'fixed' ? `,\\qquad M_{F,G} = ${f(o.foot.M)}${u(U.M)}` : ''}`);
      body += eq(`M_G = ${f(o.M)}${u(U.M)}`) + momentNote(o);
      body += res(`M_{\\max} = \\max(M;\\ M_G) = ${underlined(`${f(w.M)}${u(U.M)}`)}`);
      body += note(L('Index G: Gegenwand. Wand, Longarine und Spriess sind je mit dem grösseren Wert beider Wände nachgewiesen. Zwei Wände mit parallelen geneigten Spriessen sind verschieblich (Parallelogramm): Ein Spriess gibt an beiden Enden dieselbe waagrechte Kraft ab, die Lagerkräfte beider Wände können darum nicht zugleich gelten. Der Erddruck lagert sich um – nicht nachgewiesen.', 'Index G: opposite wall. Wall, waler and strut are each checked with the larger value of both walls. Two walls with parallel inclined struts can sway (parallelogram): a strut delivers the same horizontal force at both ends, so the reactions of both walls cannot hold at the same time. The earth pressure redistributes – not checked.'));
    } else {
      body += res(`M_{\\max} = ${underlined(`${f(w.M)}${u(U.M)}`)}`) + momentNote(own);
    }
    add(wallTitle + L(' als Durchlaufträger', ' as a continuous beam'), L(`Lagerkräfte und Moment ${U.per}`, `reactions and moment ${U.per}`), body);
  }

  // 4. Wand bemessen
  {
    let body = eq(`M_d = \\gamma_F \\cdot M_{\\max} = ${f(t.gammaF)} \\cdot ${f(w.M)} ${relation(sn(f(t.gammaF)) * sn(f(w.M)), f(w.Md))} ${f(w.Md)}${u(U.M)}`);
    body += res(`W_{${ERF()}} =\\dfrac{\\gamma_M \\cdot M_d}{f_y} = \\dfrac{${f(t.gammaM)} \\cdot ${f(w.Md)} \\cdot 10^3}{${f(w.fy, 0)}} ${relation((sn(f(t.gammaM)) * sn(f(w.Md)) * 1e3) / sn(f(w.fy, 0)), f(cm3(w.Wreq), 1))} ${underlined(`${f(cm3(w.Wreq), 1)}${u(U.W)}`)}`);
    if (r.soldier) {
      body += given(L(`Gewählt ${escapeHtml(w.name)}, ${t.grade}: W_y = ${f(cm3(w.W), 1)} cm³`, `Chosen ${escapeHtml(w.name)}, ${t.grade}: W_y = ${f(cm3(w.W), 1)} cm³`));
    } else {
      const v = w.values;
      body += given(L(`Gewählt ${escapeHtml(w.name)} (${wallFamilyName(v.family)}), ${t.sheet.grade}, f_y = ${f(w.fy, 0)} N/mm²`, `Chosen ${escapeHtml(w.name)} (${wallFamilyName(v.family)}), ${t.sheet.grade}, f_y = ${f(w.fy, 0)} N/mm²`));
      if (v.single) body += eq(`W = \\dfrac{W_{\\text{${L('Profil', 'section')}}}}{b} = \\dfrac{${f(cm3(v.Wone), 1)}${u('cm^3')}}{${f(v.b / 1000, 3)}${u('m')}} ${relation(sn(f(cm3(v.Wone), 1)) / sn(f(v.b / 1000, 3)), f(cm3(v.W), 1))} ${f(cm3(v.W), 1)}${u('cm^3/m')}`);
      else body += eq(`W = ${f(cm3(v.W), 1)}${u('cm^3/m')}\\quad \\text{(${L('je m Wand', 'per m of wall')})}`);
    }
    body += proofLine({ label: L('Biegung', 'Bending'), num: cm3(w.Wreq), den: cm3(w.W), numName: `W_{${ERF()}}`, denName: 'W', digits: 1 });
    const best = w.best;
    if (best && best.name !== w.name) body += note(L(`Leichtestes passendes Profil dieser Reihe: ${escapeHtml(best.name)} (W = ${f(cm3(best.W), 1)} ${U.Wtxt}).`, `Lightest suitable section of this series: ${escapeHtml(best.name)} (W = ${f(cm3(best.W), 1)} ${U.Wtxt}).`));
    else if (!best) body += note(L('Kein Profil dieser Reihe reicht.', 'No section of this series is sufficient.'));
    if (!r.soldier && w.bestAll && (!best || w.bestAll.name !== best.name)) body += note(L(`Leichtestes passendes Wandprofil überhaupt: ${escapeHtml(w.bestAll.name)} (${f(w.bestAll.g, 1)} kg/m²).`, `Lightest suitable wall section overall: ${escapeHtml(w.bestAll.name)} (${f(w.bestAll.g, 1)} kg/m²).`));
    add(r.soldier ? L('Rühlwandträger bemessen', 'Design of the soldier pile') : L(`${sheetWord(t).de} bemessen`, `Design of the ${sheetWord(t).en}`), L('elastisch, Biegung', 'elastic, bending'), body);
  }

  // 5. Longarine
  {
    const wl = r.waler;
    const g = wl.gov;
    const tw = t.waler;
    let body = given(L(`${tw.n} Feld${tw.n > 1 ? 'er' : ''} à a = ${f(tw.a)} m${tw.cL > 0 || tw.cR > 0 ? `, Kragarme ${f(tw.cL)} m und ${f(tw.cR)} m` : ''}, Länge ${f(wl.L)} m; ${r.pit ? 'Steifen' : 'Spriesse'} an ${wl.supports.length} Stellen`, `${tw.n} span${tw.n > 1 ? 's' : ''} of a = ${f(tw.a)} m${tw.cL > 0 || tw.cR > 0 ? `, cantilevers ${f(tw.cL)} m and ${f(tw.cR)} m` : ''}, length ${f(wl.L)} m; ${r.pit ? 'rakers' : 'struts'} at ${wl.supports.length} points`));
    body += given(r.soldier
      ? L(`Last: Einzellasten F = R je Träger alle b_T = ${f(t.post.spacing)} m. Die Lage der Träger zu den Spriessen ist offen: gerechnet in der ungünstigsten, erster Träger δ = ${f(wl.offsetM)} m vom linken Ende für das Moment${Math.abs(wl.offsetR - wl.offsetM) > 1e-9 ? `, δ = ${f(wl.offsetR)} m für die Spriesskraft` : ' und die Spriesskraft'} (${wl.posts.length} Träger).`, `Load: point loads F = R per soldier pile every b_T = ${f(t.post.spacing)} m. The position of the piles relative to the struts is open: calculated in the most unfavourable one, first pile δ = ${f(wl.offsetM)} m from the left end for the moment${Math.abs(wl.offsetR - wl.offsetM) > 1e-9 ? `, δ = ${f(wl.offsetR)} m for the strut force` : ' and the strut force'} (${wl.posts.length} piles).`)
      : w.opp ? L('Last: Streckenlast q = Lagerkraft der Wand in dieser Lage, der grössere Wert beider Wände max(R; R_G)', 'Load: line load q = wall reaction at this level, the larger value of both walls max(R; R_G)')
      : L('Last: Streckenlast q = Lagerkraft der Wand R in dieser Lage', 'Load: line load q = wall reaction R at this level'));
    if (w.opp && r.soldier) body += note(L('F: der grössere Wert beider Wände max(R; R_G).', 'F: the larger value of both walls max(R; R_G).'));
    if (tw.n > 1) body += note(r.pit
      ? L('Gerechnet als Durchlaufträger über alle Steifen (ohne Stoss). Ist die Longarine an den Steifen gestossen, trägt jedes Feld für sich: Die Feldmomente sind dann grösser als hier.', 'Calculated as a continuous beam over all rakers (no splices). If the waler is spliced at the rakers, each span carries on its own: the span moments are then larger than here.')
      : L('Gerechnet als Durchlaufträger über alle Spriesse (ohne Stoss). Ist die Longarine an den Spriessen gestossen, trägt jedes Feld für sich: Die Feldmomente sind dann grösser als hier.', 'Calculated as a continuous beam over all struts (no splices). If the waler is spliced at the struts, each span carries on its own: the span moments are then larger than here.'));
    if (w.levels.length > 1) {
      body += `<table class="grid sch-grid"><thead><tr><th>${escapeHtml(L('Lage', 'Level'))}</th><th>${r.soldier ? 'F [kN]' : 'q [kN/m]'}</th><th>M<sub>max</sub> [kNm]</th><th>R<sub>max</sub> [kN]</th></tr></thead><tbody>${w.levels.map((lv) => `<tr${lv === g ? ' class="strong"' : ''}><td>${lv.name}</td><td>${f(walerLoad(lv))}</td><td>${f(lv.waler.M)}</td><td>${f(lv.waler.Rmax)}</td></tr>`).join('')}</tbody></table>`;
      body += note(L(`Massgebend ist Lage ${g.name}.`, `Level ${g.name} governs.`));
    }
    body += eq(`${r.soldier ? 'F' : 'q'}_{${g.name}} = ${f(walerLoad(g))}${u(r.soldier ? 'kN' : 'kN/m')}\\quad\\Rightarrow\\quad M_{\\max} = ${f(g.waler.M)}${u('kNm')}`);
    body += eq(`M_d = \\gamma_F \\cdot M_{\\max} = ${f(t.gammaF)} \\cdot ${f(g.waler.M)} ${relation(sn(f(t.gammaF)) * sn(f(g.waler.M)), f(g.waler.Md))} ${f(g.waler.Md)}${u('kNm')}`);
    body += res(`W_{${ERF()}} =\\dfrac{\\gamma_M \\cdot M_d}{f_y} = \\dfrac{${f(t.gammaM)} \\cdot ${f(g.waler.Md)} \\cdot 10^3}{${f(wl.fy, 0)}} ${relation((sn(f(t.gammaM)) * sn(f(g.waler.Md)) * 1e3) / sn(f(wl.fy, 0)), f(cm3(g.waler.Wreq), 1))} ${underlined(`${f(cm3(g.waler.Wreq), 1)}${u('cm^3')}`)}`);
    body += given(L(`Gewählt ${wl.count > 1 ? `${wl.count} × ` : ''}${escapeHtml(tw.profile)}, ${t.grade}: W = ${wl.count > 1 ? `${wl.count} · ${f(cm3(wl.rec.Wy), 1)} ${rel(wl.count * sn(f(cm3(wl.rec.Wy), 1)), f(cm3(g.waler.W), 1))} ` : ''}${f(cm3(g.waler.W), 1)} cm³`, `Chosen ${wl.count > 1 ? `${wl.count} × ` : ''}${escapeHtml(tw.profile)}, ${t.grade}: W = ${wl.count > 1 ? `${wl.count} · ${f(cm3(wl.rec.Wy), 1)} ${rel(wl.count * sn(f(cm3(wl.rec.Wy), 1)), f(cm3(g.waler.W), 1))} ` : ''}${f(cm3(g.waler.W), 1)} cm³`));
    body += proofLine({ label: L('Biegung', 'Bending'), num: cm3(g.waler.Wreq), den: cm3(g.waler.W), numName: `W_{${ERF()}}`, denName: 'W', digits: 1 });
    if (wl.best && wl.best.name !== tw.profile) body += note(L(`Leichtestes passendes Profil dieser Reihe: ${wl.count > 1 ? `${wl.count} × ` : ''}${escapeHtml(wl.best.name)}.`, `Lightest suitable section of this series: ${wl.count > 1 ? `${wl.count} × ` : ''}${escapeHtml(wl.best.name)}.`));
    else if (!wl.best) body += note(L(`Kein Profil dieser Reihe reicht${wl.count < 4 ? ' – mehr Profile nebeneinander, kürzere Felder oder eine andere Reihe wählen' : ''}.`, `No section of this series is sufficient${wl.count < 4 ? ' – use more sections side by side, shorter spans or another series' : ''}.`));
    add(L('Longarine', 'Waler'), r.pit ? L('Durchlaufträger über die Steifen, je Lage', 'continuous beam over the rakers, per level') : L('Durchlaufträger über die Spriesse, je Lage', 'continuous beam over the struts, per level'), body);
  }

  // 6. Schrägsteifen und Widerlager (Baugrube)
  if (r.pit) {
    rakerSteps(t, r, add);
    if (r.heave) add(...heaveStep(t, r));
    return parts.join('');
  }

  // 6. Spriess
  {
    const s = r.strut;
    const g = s.gov;
    const res0 = s.res;
    const sNo = `S${g.waler.RmaxIdx + 1}`;
    let body = given(L(`Grösste Druckkraft aus der Longarine (grösste positive Lagerkraft): Lage ${g.name}, Spriess ${sNo}, R = ${f(g.waler.Rmax)} kN`, `Largest compression from the waler (largest positive reaction): level ${g.name}, strut ${sNo}, R = ${f(g.waler.Rmax)} kN`));
    const lifts = r.warnings.filter((x) => x.kind === 'strutLift');
    if (lifts.length) body += note(L(`Zug im Spriess (negative Lagerkraft der Longarine): ${liftList(lifts, r)}. Ein Spriess ist für Druck gebaut – unter Zug löst er sich von der Longarine, die dann anders trägt als gerechnet. ${liftAdvice(t)}`, `Tension in the strut (negative waler reaction): ${liftList(lifts, r)}. A strut is built for compression – under tension it comes away from the waler, which then carries differently from the calculation. ${liftAdvice(t)}`));
    if (t.strut.alpha > 0) {
      body += eq(`N = \\dfrac{R}{\\cos\\alpha} = \\dfrac{${f(g.waler.Rmax)}}{\\cos ${f(t.strut.alpha, 1)}^\\circ} ${relation(sn(f(g.waler.Rmax)) / Math.cos((sn(f(t.strut.alpha, 1)) * Math.PI) / 180), f(g.strut.N))} ${f(g.strut.N)}${u('kN')}`);
      body += eq(`V = R \\cdot \\tan\\alpha = ${f(g.waler.Rmax)} \\cdot \\tan ${f(t.strut.alpha, 1)}^\\circ ${relation(sn(f(g.waler.Rmax)) * Math.tan((sn(f(t.strut.alpha, 1)) * Math.PI) / 180), f(g.strut.V))} ${f(g.strut.V)}${u('kN')}`);
      body += note(L(`V: senkrechte Komponente je Spriess. Anschluss des Spriesses und Auflager der Longarine (Konsole) müssen sie aufnehmen – nicht nachgewiesen. R: grössere Lagerkraft beider Wände (Gegenwand mit den um Δz = ${f(r.wall.opp.drop)} m tieferen Lagen gerechnet).`, `V: vertical component per strut. The strut connection and the waler bearing (bracket) must carry it – not checked. R: larger reaction of both walls (opposite wall calculated with the levels Δz = ${f(r.wall.opp.drop)} m deeper).`));
    } else body += eq(`N = R = ${f(g.strut.N)}${u('kN')}`);
    if (s.kind === 'channel') add(L('Spriess', 'Strut'), L('Kanalstrebe: Gebrauchslast aus der Typprüfung', 'trench strut: working load from the type test'), body + channelBody(t, r));
    else if (s.kind === 'prop') add(L('Spriess', 'Strut'), L('Deckenstütze: als Spriess nicht zugelassen', 'slab prop: not permitted as a strut'), body + propBody(t, r));
    else if (s.kind === 'timber') add(L('Spriess', 'Strut'), L('Holz: Druck mit Knicken nach EN 1995-1-1', 'timber: compression with buckling to EN 1995-1-1'), body + timberBody(t, r));
    else {
      body += res(`N_d = \\gamma_F \\cdot N = ${f(t.gammaF)} \\cdot ${f(g.strut.N)} ${relation(sn(f(t.gammaF)) * sn(f(g.strut.N)), f(g.strut.Nd))} ${underlined(`${f(g.strut.Nd)}${u('kN')}`)}`);
      body += given(L(`Gewählt ${escapeHtml(s.name)}, ${t.grade}: A = ${f(res0.A / 100, 2)} cm², f_y = ${f(res0.fy, 0)} N/mm²`, `Chosen ${escapeHtml(s.name)}, ${t.grade}: A = ${f(res0.A / 100, 2)} cm², f_y = ${f(res0.fy, 0)} N/mm²`));
      const c4 = res0.cls === 4 && Number.isFinite(res0.Aeff);
      if (c4) body += given(L(`Querschnittsklasse 4: Die dünnen Bleche beulen örtlich, es zählt die wirksame Fläche A_eff = ${f(res0.Aeff / 100, 2)} cm² (EN 1993-1-5).`, `Cross-section class 4: the thin plates buckle locally, the effective area A_eff = ${f(res0.Aeff / 100, 2)} cm² counts (EN 1993-1-5).`));
      if (res0.unsupported) {
        body += note(L(`${escapeHtml(res0.unsupported)}. Ein dickeres oder kleineres Rohr wählen.`, `${escapeHtml(res0.unsupported)}. Choose a thicker or smaller tube.`));
      } else if (s.buckling) {
        body += eq(`l_K = ${t.strut.lk !== null ? f(s.Lk) : t.strut.alpha > 0 ? `\\dfrac{${f(t.width)}}{\\cos ${f(t.strut.alpha, 1)}^\\circ} = ${f(s.Lk)}` : f(s.Lk)}${u('m')}${t.strut.lk === null ? `\\quad \\text{(${t.strut.alpha > 0 ? L('Länge des geneigten Spriesses', 'length of the inclined strut') : L('lichte Grabenbreite', 'clear trench width')})}` : ''}`);
        body += eq(`\\lambda_K = \\dfrac{l_K}{i} = \\dfrac{${f(s.Lk * 1000, 0)}}{${f(res0.i, 1)}} ${relation(sn(f(s.Lk * 1000, 0)) / sn(f(res0.i, 1)), f(res0.lambdaK, 1))} ${f(res0.lambdaK, 1)},\\qquad \\bar\\lambda_K = \\dfrac{\\lambda_K}{\\lambda_E}${c4 ? ' \\cdot \\sqrt{\\dfrac{A_{eff}}{A}}' : ''} = \\dfrac{${f(res0.lambdaK, 1)}}{${f(res0.lambdaE, 1)}}${c4 ? ` \\cdot \\sqrt{\\dfrac{${f(res0.Aeff, 0)}}{${f(res0.A, 0)}}}` : ''} ${relation((sn(f(res0.lambdaK, 1)) / sn(f(res0.lambdaE, 1))) * (c4 ? Math.sqrt(sn(f(res0.Aeff, 0)) / sn(f(res0.A, 0))) : 1), f(res0.lambdaBar, 3))} ${f(res0.lambdaBar, 3)}`);
        body += eq(`\\text{${L('Kurve', 'curve')} ${res0.curve}},\\ \\alpha = ${res0.alpha}:\\quad \\chi_K = ${f(res0.chi, 3)}`);
        body += res(`N_{K,Rd} = \\dfrac{\\chi_K \\cdot ${c4 ? 'A_{eff}' : 'A'} \\cdot f_y}{\\gamma_M} = \\dfrac{${f(res0.chi, 3)} \\cdot ${f(c4 ? res0.Aeff : res0.A, 0)} \\cdot ${f(res0.fy, 0)}}{${f(t.gammaM)} \\cdot 1000} ${relation((sn(f(res0.chi, 3)) * sn(f(c4 ? res0.Aeff : res0.A, 0)) * sn(f(res0.fy, 0))) / (sn(f(t.gammaM)) * 1000), f(res0.NRd, 1))} ${underlined(`${f(res0.NRd, 1)}${u('kN')}`)}`);
        body += proofLine({ label: L('Knicken', 'Buckling'), num: g.strut.Nd, den: res0.NRd, numName: 'N_d', denName: 'N_{K,Rd}', digits: 1 });
      } else {
        body += res(`N_{Rd} = \\dfrac{${c4 ? 'A_{eff}' : 'A'} \\cdot f_y}{\\gamma_M} = \\dfrac{${f(c4 ? res0.Aeff : res0.A, 0)} \\cdot ${f(res0.fy, 0)}}{${f(t.gammaM)} \\cdot 1000} ${relation((sn(f(c4 ? res0.Aeff : res0.A, 0)) * sn(f(res0.fy, 0))) / (sn(f(t.gammaM)) * 1000), f(res0.NRd, 1))} ${underlined(`${f(res0.NRd, 1)}${u('kN')}`)}`);
        body += proofLine({ label: L('Druck', 'Compression'), num: g.strut.Nd, den: res0.NRd, numName: 'N_d', denName: 'N_{Rd}', digits: 1 });
        body += note(L('Ohne Knicknachweis gerechnet (abgeschaltet).', 'Calculated without a buckling check (switched off).'));
      }
      if (s.best && s.best.name !== s.name) body += note(L(`Leichtestes passendes Profil dieser Reihe: ${escapeHtml(s.best.name)} (N_Rd = ${f(s.best.NRd, 1)} kN).`, `Lightest suitable section of this series: ${escapeHtml(s.best.name)} (N_Rd = ${f(s.best.NRd, 1)} kN).`));
      else if (!s.best && g.strut.Nd > 0) body += note(L('Kein Profil dieser Reihe reicht – eine andere Reihe wählen oder die Spriesse enger setzen.', 'No section of this series is sufficient – choose another series or place the struts closer together.'));
      add(L('Spriess', 'Strut'), s.buckling ? L('Druck mit Knicken nach SIA 263', 'compression with buckling to SIA 263') : L('Druck', 'compression'), body);
    }
  }

  // 7. Grundbruch
  if (r.heave) add(...heaveStep(t, r));
  return parts.join('');
}

// ---------- Spriess mit Last aus der Herstellerprüfung (trench-struts.js) ----------

// Zitat in der Sprache des Dokuments, in der anderen Sprache mit Übersetzung
// Stand in Klammern; ohne, wenn er schon im Namen steht
const quoteText = (q) => (q.lang === 'de' ? L(`„${q.text}“`, `“${q.text}” (${q.en})`) : L(`„${q.text}“ (${q.de})`, `“${q.text}”`));
const strutDocRef = (key, page) => docRef(STRUT_DOCS[key], page);

// Fundstelle mit Tabelle oder Abschnitt statt Seite
const strutDocAt = (key, where) => `${docLabel(STRUT_DOCS[key], true)}, ${where}`;

// Holz: Knicken nach EN 1995-1-1, 6.3.2 mit k_c; Werte aus Blaß/Sandhaas (KIT), Kontrolle mit DIN 4124 Tab. 3
function timberBody(t, r) {
  const s = r.strut;
  const g = s.gov;
  const x = s.res;
  const T = TIMBER;
  const round = x.s.shape === 'round';
  const cm = (mm) => f(mm / 10, 1);
  let body = res(`N_d = \\gamma_F \\cdot N = ${f(t.gammaF)} \\cdot ${f(g.strut.N)} ${relation(sn(f(t.gammaF)) * sn(f(g.strut.N)), f(g.strut.Nd))} ${underlined(`${f(g.strut.Nd)}${u('kN')}`)}`);
  body += given(round
    ? L(`Gewählt ${escapeHtml(s.name)} aus Nadelholz ${T.grade}: d = ${cm(x.s.d)} cm (kleinster Durchmesser, Zopf)`, `Chosen ${escapeHtml(timberName(s.name))} of softwood ${T.grade}: d = ${cm(x.s.d)} cm (smallest diameter, top end)`)
    : L(`Gewählt ${escapeHtml(s.name)} aus Nadelholz ${T.grade}: b = h = ${cm(x.s.b)} cm`, `Chosen ${escapeHtml(timberName(s.name))} of softwood ${T.grade}: b = h = ${cm(x.s.b)} cm`));
  body += eq(round
    ? `A = \\dfrac{\\pi \\cdot d^2}{4} = ${f(x.A / 100, 1)}\\,\\text{cm}^2,\\qquad i = \\dfrac{d}{4} = ${f(x.i / 10, 2)}\\,\\text{cm}`
    : `A = b^2 = ${f(x.A / 100, 1)}\\,\\text{cm}^2,\\qquad i = \\dfrac{b}{\\sqrt{12}} = ${f(x.i / 10, 2)}\\,\\text{cm}`);
  body += given(L(`Kennwerte C24: f_c,0,k = ${f(T.fc0k, 0)} N/mm², E_0,05 = ${f(T.E005, 0)} N/mm² (${strutDocAt('kit', 'Tab. B6-2, nach EN 338')}). Im Graben ist das Holz feucht: Nutzungsklasse 3; der Graben steht 1 Woche bis 6 Monate offen: Lasteinwirkungsdauer „mittel“, k_mod = ${f(T.kmod)} (Tab. C1-4); γ_M = ${f(T.gammaM, 1)} (Tab. C1-3)`,
    `Values for C24: f_c,0,k = ${f(T.fc0k, 0)} N/mm², E_0,05 = ${f(T.E005, 0)} N/mm² (${strutDocAt('kit', 'Tab. B6-2, to EN 338')}). In the trench the timber is wet: service class 3; the excavation stays open 1 week to 6 months: load duration “medium”, k_mod = ${f(T.kmod)} (Tab. C1-4); γ_M = ${f(T.gammaM, 1)} (Tab. C1-3)`));
  body += eq(`l_K = ${t.strut.lk !== null ? f(s.Lk) : t.strut.alpha > 0 ? `\\dfrac{${f(t.width)}}{\\cos ${f(t.strut.alpha, 1)}^\\circ} = ${f(s.Lk)}` : f(s.Lk)}${u('m')}${t.strut.lk === null ? `\\quad \\text{(${t.strut.alpha > 0 ? L('Länge des geneigten Spriesses', 'length of the inclined strut') : L('lichte Grabenbreite', 'clear trench width')})}` : `\\quad \\text{(${L('eingegeben', 'given')})}`}`);
  body += eq(`\\lambda = \\dfrac{l_K}{i} = \\dfrac{${f(s.Lk * 1000, 0)}}{${f(x.i, 1)}} ${relation(sn(f(s.Lk * 1000, 0)) / sn(f(x.i, 1)), f(x.lambda, 1))} ${f(x.lambda, 1)},\\qquad \\lambda_{rel} = \\dfrac{\\lambda}{\\pi} \\sqrt{\\dfrac{f_{c,0,k}}{E_{0,05}}} = \\dfrac{${f(x.lambda, 1)}}{\\pi} \\sqrt{\\dfrac{${f(T.fc0k, 0)}}{${f(T.E005, 0)}}} ${relation((sn(f(x.lambda, 1)) / Math.PI) * Math.sqrt(sn(f(T.fc0k, 0)) / sn(f(T.E005, 0))), f(x.lamRel, 3))} ${f(x.lamRel, 3)}`);
  if (x.lamRel > 0.3) {
    body += eq(`k = 0.5 \\cdot \\left(1 + \\beta_c \\cdot (\\lambda_{rel} - 0.3) + \\lambda_{rel}^2\\right) = 0.5 \\cdot \\left(1 + ${f(T.betaC, 1)} \\cdot (${f(x.lamRel, 3)} - 0.3) + ${f(x.lamRel, 3)}^2\\right) ${relation(0.5 * (1 + sn(f(T.betaC, 1)) * (sn(f(x.lamRel, 3)) - 0.3) + sn(f(x.lamRel, 3)) ** 2), f(x.k, 3))} ${f(x.k, 3)}`);
    body += eq(`k_c = \\dfrac{1}{k + \\sqrt{k^2 - \\lambda_{rel}^2}} = \\dfrac{1}{${f(x.k, 3)} + \\sqrt{${f(x.k, 3)}^2 - ${f(x.lamRel, 3)}^2}} ${relation(1 / (sn(f(x.k, 3)) + Math.sqrt(sn(f(x.k, 3)) ** 2 - sn(f(x.lamRel, 3)) ** 2)), f(x.kc, 3))} ${f(x.kc, 3)}`);
  } else body += eq(`\\lambda_{rel} \\le 0.3:\\quad k_c = 1`);
  body += eq(`f_{c,0,d} = \\dfrac{k_{mod} \\cdot f_{c,0,k}}{\\gamma_M} = \\dfrac{${f(T.kmod)} \\cdot ${f(T.fc0k, 0)}}{${f(T.gammaM, 1)}} = ${f(x.fc0d, 2)}${u('N/mm^2')}`);
  body += res(`N_{Rd} = k_c \\cdot f_{c,0,d} \\cdot A = \\dfrac{${f(x.kc, 3)} \\cdot ${f(x.fc0d, 2)} \\cdot ${f(x.A, 0)}}{1000} ${relation((sn(f(x.kc, 3)) * sn(f(x.fc0d, 2)) * sn(f(x.A, 0))) / 1000, f(x.NRd, 1))} ${underlined(`${f(x.NRd, 1)}${u('kN')}`)}`);
  body += proofLine({ label: L('Knicken', 'Buckling'), num: g.strut.Nd, den: x.NRd, numName: 'N_d', denName: 'N_{Rd}', digits: 1 });
  body += note(L(`EN 1995-1-1, 6.3.2 (Ersatzstab), β_c = ${f(T.betaC, 1)} für Vollholz (${strutDocAt('kit', 'Abschnitt D2')}). Rundholz ist wie Vollholz C24 gerechnet, ohne die Erhöhung, die manche Regeln für Rundholz erlauben – auf der sicheren Seite.`,
    `EN 1995-1-1, 6.3.2 (equivalent member), β_c = ${f(T.betaC, 1)} for solid timber (${strutDocAt('kit', 'section D2')}). Round timber is calculated like solid timber C24, without the increase some rules allow for round timber – on the safe side.`));
  if (round) {
    const [sk1, P1] = DIN4124_ROUND10[0];
    const [sk2, P2] = DIN4124_ROUND10[DIN4124_ROUND10.length - 1];
    const c1 = timberResistance('Rundholz Ø10', sk1).NRd / t.gammaF;
    const c2 = timberResistance('Rundholz Ø10', sk2).NRd / t.gammaF;
    body += note(L(`Kontrolle mit dem Normverbau nach DIN 4124:1981, Tab. 3: Rundholz Ø10 cm bei s_k = ${f(sk1)} m für P = ${f(P1, 0)} kN, bei ${f(sk2)} m für ${f(P2, 0)} kN (zulässige Kraft). Diese Rechnung gibt dafür N_Rd / γ_F = ${f(c1, 1)} kN bzw. ${f(c2, 1)} kN – dieselbe Grössenordnung.`,
      `Check against the standard shoring of DIN 4124:1981, Tab. 3: round timber Ø10 cm at s_k = ${f(sk1)} m for P = ${f(P1, 0)} kN, at ${f(sk2)} m for ${f(P2, 0)} kN (permissible force). This calculation gives N_Rd / γ_F = ${f(c1, 1)} kN and ${f(c2, 1)} kN – the same order of magnitude.`));
  }
  if (s.best && s.best.name !== s.name) body += note(L(`Leichtester passender Querschnitt gleicher Form: ${escapeHtml(s.best.name)} (N_Rd = ${f(s.best.NRd, 1)} kN).`, `Lightest suitable section of the same shape: ${escapeHtml(timberName(s.best.name))} (N_Rd = ${f(s.best.NRd, 1)} kN).`));
  else if (!s.best && g.strut.Nd > 0) body += note(L('Kein Holzquerschnitt der Liste reicht – die Spriesse enger setzen oder ein Rohr bzw. Walzprofil wählen.', 'No timber section of the list is sufficient – place the struts closer together or choose a tube or rolled section.'));
  return body;
}

// Kanalstrebe: Länge von Longarine zu Longarine, Grösse im Bereich, kleinere Gebrauchslast, Nachweis N ≤ F_zul
function channelBody(t, r) {
  const s = r.strut;
  const g = s.gov;
  const c = s.res;
  const hw = r.waler.rec && Number.isFinite(r.waler.rec.h) ? r.waler.rec.h / 1000 : 0;
  const al = f(t.strut.alpha, 1);
  let body = given(L(`Länge der Strebe von Anlagefläche zu Anlagefläche: Vor jeder Wand liegt die Longarine ${escapeHtml(t.waler.profile)} mit der Profilhöhe h_L = ${f(hw, 3)} m`, `Length of the strut from bearing face to bearing face: in front of each wall lies the waler ${escapeHtml(t.waler.profile)} with the section depth h_L = ${f(hw, 3)} m`));
  body += eq(`L = ${t.strut.alpha > 0 ? `\\dfrac{b - 2 \\cdot h_L}{\\cos\\alpha} = \\dfrac{${f(t.width)} - 2 \\cdot ${f(hw, 3)}}{\\cos ${al}^\\circ}` : `b - 2 \\cdot h_L = ${f(t.width)} - 2 \\cdot ${f(hw, 3)}`} = ${f(s.L)}${u('m')}`);
  body += given(L(`Gewählt Kanalstrebe Schake ${escapeHtml(c.name)} (Spindel Ø${c.s.d} mm, ${f(c.s.g, 1)} kg): Länge ${channelRangeText(c.s)}, Gebrauchslast ${f(c.F[0], 1)} kN am kurzen und ${f(c.F[1], 1)} kN am langen Ende (${strutDocRef(c.s.doc, c.s.page)})`, `Chosen trench strut Schake ${escapeHtml(c.name)} (spindle Ø${c.s.d} mm, ${f(c.s.g, 1)} kg): length ${channelRangeText(c.s)}, working load ${f(c.F[0], 1)} kN at the short and ${f(c.F[1], 1)} kN at the long end (${strutDocRef(c.s.doc, c.s.page)})`));
  body += eq(`${f(c.s.L[0])} \\le L = ${f(s.L)} \\le ${f(c.s.L[1])}${u('m')}\\quad \\text{(${L('Grösse passt', 'size fits')})}`);
  body += res(`F_{${ZUL()}} = \\min(${f(c.F[0], 1)};\\ ${f(c.F[1], 1)}) = ${underlined(`${f(c.Fzul, 1)}${u('kN')}`)}`);
  body += note(L('Zwischenwerte nennt die Anleitung nicht. Die Tragfähigkeit fällt mit der Länge eher gekrümmt ab, eine Gerade zwischen den beiden Enden läge darüber – darum gilt auf der sicheren Seite der kleinere Wert für den ganzen Bereich.', 'The instructions give no intermediate values. The capacity tends to fall with length along a curve, so a straight line between the two ends would lie above it – on the safe side the smaller value therefore applies to the whole range.'));
  body += proofLine({ label: L('Gebrauchslast', 'Working load'), num: g.strut.N, den: c.Fzul, numName: 'N', denName: `F_{${ZUL()}}`, digits: 1 });
  body += note(L('N ohne γ_F: In der Gebrauchslast steckt die Sicherheit schon. DIN 4124:1981, 9.4.4: Bei stählernen Kanalstreben gelten die bei der Prüfung festgestellten Nutzlasten. Kein Knicknachweis aus Profilwerten – das Knicken ist in der Typprüfung enthalten.', 'N without γ_F: the working load already contains the safety. DIN 4124:1981, 9.4.4: for steel trench struts the working loads found in the test apply. No buckling check from section values – buckling is covered by the type test.'));
  if (s.best && s.best.name !== s.name) body += note(L(`Leichteste passende Kanalstrebe: ${escapeHtml(s.best.name)} (${channelRangeText(s.best.s)}, F_zul = ${f(s.best.Fzul, 1)} kN, ${f(s.best.g, 1)} kg).`, `Lightest suitable trench strut: ${escapeHtml(s.best.name)} (${channelRangeText(s.best.s)}, F_lim = ${f(s.best.Fzul, 1)} kN, ${f(s.best.g, 1)} kg).`));
  else if (!s.best && g.strut.N > 0) body += note(L('Keine Kanalstrebe passt bei dieser Länge und Kraft – die Spriesse enger setzen oder ein Rohr bzw. Walzprofil wählen.', 'No trench strut fits this length and force – place the struts closer together or choose a tube or rolled section.'));
  return body;
}

// Deckenstütze: Fundstelle, warum sie kein Spriess ist; kein Nachweis
function propBody(t, r) {
  const s = r.strut;
  const p = s.res.p;
  let body = given(L(`Gewählt ${escapeHtml(p.name)}: Deckenstütze nach EN 1065, als Bauteil von Traggerüsten zugelassen`, `Chosen ${escapeHtml(p.name)}: slab prop to EN 1065, approved as a component of falsework`));
  body += note(L(`Der Hersteller lässt sie nur lotrecht zu: ${quoteText(p.quote)} (${strutDocRef(p.doc, p.page)})${p.also ? `, dazu ${quoteText(p.also.quote)} (${strutDocRef(p.also.doc, p.also.page)})` : ''}. Als waagrechter Spriess ist sie darum nicht zugelassen, und ihre Tragfähigkeit gilt dafür nicht.`, `The manufacturer approves it for vertical use only: ${quoteText(p.quote)} (${strutDocRef(p.doc, p.page)})${p.also ? `, also ${quoteText(p.also.quote)} (${strutDocRef(p.also.doc, p.also.page)})` : ''}. It is therefore not permitted as a horizontal strut, and its load capacity does not apply to that use.`));
  body += res(`\\text{${L('Kein Nachweis: als Spriess nicht zugelassen', 'No check: not permitted as a strut')}}`);
  body += note(L(`Kanalstrebe, Rohr oder Walzprofil wählen. Zu tragen sind N = ${f(s.gov.strut.N)} kN je Spriess (N_d = ${f(s.gov.strut.Nd)} kN).`, `Choose a trench strut, tube or rolled section. To be carried: N = ${f(s.gov.strut.N)} kN per strut (N_d = ${f(s.gov.strut.Nd)} kN).`));
  return body;
}

// ---------- Einseitige Baugrube: Schrägsteifen und Widerlager ----------

function rakerSteps(t, r, add) {
  const lvs = r.wall.levels;
  const g = r.strut.gov;
  const a = t.abut;
  const ab = r.abut;
  const geo = r.rake;
  // Geometrie: je Steife ein Fundament, alle Steifen gleich geneigt, Fuss in der Mitte der Lagerfläche
  {
    const al = f(geo.alpha, 1);
    let body = given(L(`Fundament je Steife: l_F = ${f(a.l)} m, b_F = ${f(a.b)} m, d_F = ${f(a.d)} m, davon t_F = ${f(a.emb)} m unter der Sohle, Oberkante h_s = d_F − t_F = ${f(geo.hs)} m über der Sohle`, `One footing per raker: l_F = ${f(a.l)} m, b_F = ${f(a.b)} m, d_F = ${f(a.d)} m, of which t_F = ${f(a.emb)} m below the base, top h_s = d_F − t_F = ${f(geo.hs)} m above the base`));
    body += given(L(`Lagerfläche rechtwinklig zur Steife an der wandseitigen Oberkante: L_s = h_Steife + 2 · 0.10 = ${f(geo.hp, 3)} + 0.20 = ${f(geo.Ls, 3)} m. Kopf der Steife vor der Longarine: x_0 = h_Longarine = ${f(geo.x0, 3)} m vor der Wand`, `Bearing face perpendicular to the raker at the top edge facing the wall: L_s = h_raker + 2 · 0.10 = ${f(geo.hp, 3)} + 0.20 = ${f(geo.Ls, 3)} m. Raker head in front of the waler: x_0 = h_waler = ${f(geo.x0, 3)} m in front of the wall`));
    const low = lvs[lvs.length - 1];
    if (t.rake.mode === 'alpha') body += given(L(`Neigung aller Steifen α = ${al}° (eingegeben)`, `Inclination of all rakers α = ${al}° (entered)`));
    else {
      body += given(L(`Abstand Wand – Fundament der untersten Steife c_${low.name} = ${f(t.rake.dist)} m (eingegeben), alle Steifen gleich geneigt`, `Distance wall – footing of the lowest raker c_${low.name} = ${f(t.rake.dist)} m (entered), all rakers equally inclined`));
      body += eq(`\\left(c_{${low.name}} + \\dfrac{L_s}{2} \\sin\\alpha - x_0\\right) \\cdot \\tan\\alpha = h - z_{${low.name}} - h_s + \\dfrac{L_s}{2} \\cos\\alpha\\quad\\Rightarrow\\quad \\alpha = ${al}^\\circ`);
    }
    body += eq(`y_P = h_s - \\dfrac{L_s}{2} \\cdot \\cos\\alpha = ${f(geo.hs)} - \\dfrac{${f(geo.Ls, 3)}}{2} \\cdot \\cos ${al}^\\circ = ${f(geo.yP, 3)}${u('m')}\\quad \\text{(${L('Fusspunkt über der Sohle', 'foot point above the base')})}`);
    body += `<table class="grid sch-grid"><thead><tr><th>${escapeHtml(L('Lage', 'Level'))}</th><th>Δy = h − z − y<sub>P</sub> [m]</th><th>x<sub>P</sub> − x<sub>0</sub> = Δy / tan α [m]</th><th>l = Δy / sin α [m]</th><th>c = x<sub>P</sub> − L<sub>s</sub> · sin α / 2 [m]</th></tr></thead><tbody>${lvs.map((lv) => `<tr><td>${lv.name}</td><td>${f(lv.rake.dy)}</td><td>${f(lv.rake.dx)}</td><td>${f(lv.rake.L)}</td><td>${f(lv.rake.c)}</td></tr>`).join('')}</tbody></table>`;
    body += res(`c_{\\max} + l_F = ${f(geo.cMax)} + ${f(a.l)} = ${f(geo.cMax + a.l)} \\le B = ${f(t.width)}${u('m')}`);
    body += note(L(`c: Abstand Wand – wandseitige Vorderkante des Fundaments. Je Steifenachse (Abstand a = ${f(t.waler.a)} m) liegen die Fundamente hintereinander; die obere Steife geht über das untere Fundament hinweg. Die Länge L_s der Lagerfläche ist eine Annahme der App (Kopfplatte mit 0.10 m Rand je Seite).`, `c: distance wall – front edge of the footing facing the wall. Per raker axis (spacing a = ${f(t.waler.a)} m) the footings lie one behind the other; the upper raker passes over the lower footing. The length L_s of the bearing face is an assumption of the app (end plate with a 0.10 m margin each side).`));
    add(L('Geometrie der Schrägsteifen', 'Geometry of the rakers'), L('vom Kopf an der Longarine bis zur Lagerfläche des Fundaments', 'from the head at the waler down to the bearing face of the footing'), body);
  }
  // Steifen
  {
    const res0 = r.strut.res;
    let body = given(L('Kraft je Steife = grösste positive Lagerkraft der Longarine in der Lage', 'Force per raker = largest positive waler reaction at the level'));
    body += `<table class="grid sch-grid"><thead><tr><th>${escapeHtml(L('Lage', 'Level'))}</th><th>α [°]</th><th>R [kN]</th><th>N = R / cos α [kN]</th><th>V = R · tan α [kN]</th><th>l<sub>K</sub> [m]</th><th>N<sub>d</sub> [kN]</th><th>N<sub>Rd</sub> [kN]</th><th>η</th></tr></thead><tbody>${lvs.map((lv) => `<tr${lv === g ? ' class="strong"' : ''}><td>${lv.name}</td><td>${f(lv.rake.alpha, 1)}</td><td>${f(lv.waler.Rmax)}</td><td>${f(lv.strut.N)}</td><td>${f(lv.strut.V)}</td><td>${f(lv.rake.Lk)}</td><td>${f(lv.strut.Nd)}</td><td>${Number.isFinite(lv.strut.NRd) ? f(lv.strut.NRd, 1) : '–'}</td><td>${Number.isFinite(lv.strut.eta) ? f(lv.strut.eta, 2) : '–'}</td></tr>`).join('')}</tbody></table>`;
    if (lvs.length > 1) body += note(L(`Massgebend ist die Steife der Lage ${g.name} (grösste Ausnutzung).`, `The raker of level ${g.name} governs (largest utilisation).`));
    body += eq(`N_{${g.name}} = \\dfrac{R}{\\cos\\alpha} = \\dfrac{${f(g.waler.Rmax)}}{\\cos ${f(g.rake.alpha, 1)}^\\circ} ${relation(sn(f(g.waler.Rmax)) / Math.cos((sn(f(g.rake.alpha, 1)) * Math.PI) / 180), f(g.strut.N))} ${f(g.strut.N)}${u('kN')}`);
    body += res(`N_d = \\gamma_F \\cdot N = ${f(t.gammaF)} \\cdot ${f(g.strut.N)} ${relation(sn(f(t.gammaF)) * sn(f(g.strut.N)), f(g.strut.Nd))} ${underlined(`${f(g.strut.Nd)}${u('kN')}`)}`);
    body += given(L(`Gewählt ${escapeHtml(r.strut.name)}, ${t.grade}: A = ${f(res0.A / 100, 2)} cm², f_y = ${f(res0.fy, 0)} N/mm²`, `Chosen ${escapeHtml(r.strut.name)}, ${t.grade}: A = ${f(res0.A / 100, 2)} cm², f_y = ${f(res0.fy, 0)} N/mm²`));
    const c4 = res0.cls === 4 && Number.isFinite(res0.Aeff);
    if (res0.unsupported) body += note(L(`${escapeHtml(res0.unsupported)}. Ein dickeres oder kleineres Rohr wählen.`, `${escapeHtml(res0.unsupported)}. Choose a thicker or smaller tube.`));
    else if (r.strut.buckling) {
      body += eq(`l_K = ${f(g.rake.Lk)}${u('m')}${t.strut.lk === null ? `\\quad \\text{(${L('Länge der Steife bis zum Fundament', 'length of the raker down to the footing')})}` : ''}`);
      body += eq(`\\lambda_K = \\dfrac{l_K}{i} = \\dfrac{${f(g.rake.Lk * 1000, 0)}}{${f(res0.i, 1)}} ${relation(sn(f(g.rake.Lk * 1000, 0)) / sn(f(res0.i, 1)), f(res0.lambdaK, 1))} ${f(res0.lambdaK, 1)},\\qquad \\bar\\lambda_K = \\dfrac{${f(res0.lambdaK, 1)}}{${f(res0.lambdaE, 1)}}${c4 ? ` \\cdot \\sqrt{\\dfrac{${f(res0.Aeff, 0)}}{${f(res0.A, 0)}}}` : ''} ${relation((sn(f(res0.lambdaK, 1)) / sn(f(res0.lambdaE, 1))) * (c4 ? Math.sqrt(sn(f(res0.Aeff, 0)) / sn(f(res0.A, 0))) : 1), f(res0.lambdaBar, 3))} ${f(res0.lambdaBar, 3)}`);
      body += eq(`\\text{${L('Kurve', 'curve')} ${res0.curve}},\\ \\alpha = ${res0.alpha}:\\quad \\chi_K = ${f(res0.chi, 3)}`);
      body += res(`N_{K,Rd} = \\dfrac{\\chi_K \\cdot ${c4 ? 'A_{eff}' : 'A'} \\cdot f_y}{\\gamma_M} = \\dfrac{${f(res0.chi, 3)} \\cdot ${f(c4 ? res0.Aeff : res0.A, 0)} \\cdot ${f(res0.fy, 0)}}{${f(t.gammaM)} \\cdot 1000} ${relation((sn(f(res0.chi, 3)) * sn(f(c4 ? res0.Aeff : res0.A, 0)) * sn(f(res0.fy, 0))) / (sn(f(t.gammaM)) * 1000), f(res0.NRd, 1))} ${underlined(`${f(res0.NRd, 1)}${u('kN')}`)}`);
      body += proofLine({ label: L('Knicken', 'Buckling'), num: g.strut.Nd, den: res0.NRd, numName: 'N_d', denName: 'N_{K,Rd}', digits: 1 });
      body += note(L('Knicken um die schwache Achse über die ganze Länge (ohne Zwischenhalt); Eigengewicht der Steife nicht angesetzt.', 'Buckling about the weak axis over the full length (no intermediate restraint); self-weight of the raker not included.'));
    } else {
      body += res(`N_{Rd} = \\dfrac{${c4 ? 'A_{eff}' : 'A'} \\cdot f_y}{\\gamma_M} = \\dfrac{${f(c4 ? res0.Aeff : res0.A, 0)} \\cdot ${f(res0.fy, 0)}}{${f(t.gammaM)} \\cdot 1000} ${relation((sn(f(c4 ? res0.Aeff : res0.A, 0)) * sn(f(res0.fy, 0))) / (sn(f(t.gammaM)) * 1000), f(res0.NRd, 1))} ${underlined(`${f(res0.NRd, 1)}${u('kN')}`)}`);
      body += proofLine({ label: L('Druck', 'Compression'), num: g.strut.Nd, den: res0.NRd, numName: 'N_d', denName: 'N_{Rd}', digits: 1 });
      body += note(L('Ohne Knicknachweis gerechnet (abgeschaltet).', 'Calculated without a buckling check (switched off).'));
    }
    const s = r.strut;
    if (s.best && s.best.name !== s.name) body += note(L(`Leichtestes Profil dieser Reihe, das in allen Lagen reicht: ${escapeHtml(s.best.name)}.`, `Lightest section of this series that suffices at all levels: ${escapeHtml(s.best.name)}.`));
    else if (!s.best && g.strut.Nd > 0) body += note(L('Kein Profil dieser Reihe reicht – eine andere Reihe wählen oder die Steifen enger setzen.', 'No section of this series is sufficient – choose another series or place the rakers closer together.'));
    add(L('Schrägsteifen', 'Rakers'), s.buckling ? L('Druck mit Knicken nach SIA 263', 'compression with buckling to SIA 263') : L('Druck', 'compression'), body);
  }
  // Widerlager: Lasten, Gleiten (je Fundament, ausführlich das massgebende)
  {
    const gs = ab.govSlide;
    const sl = gs.slide;
    const tA = `\\tan ${f(geo.alpha, 1)}^\\circ`;
    let body = given(L('Je Steife ein Fundament: H = R (Lagerkraft der Longarine an der Steife), V = R · tan α', 'One footing per raker: H = R (waler reaction at the raker), V = R · tan α'));
    body += eq(`G = \\gamma_c \\cdot l_F \\cdot b_F \\cdot d_F = ${f(a.gc, 1)} \\cdot ${f(a.l)} \\cdot ${f(a.b)} \\cdot ${f(a.d)} = ${f(ab.G)}${u('kN')}`);
    body += given(a.deltaMode === 'phi' ? L(`Sohlfuge Ortbeton: δ = φ = ${f(ab.delta, 1)}°`, `Base joint cast in situ: δ = φ = ${f(ab.delta, 1)}°`) : L(`Reibungswinkel der Sohlfuge δ = ${f(ab.delta, 1)}° (eingegeben)`, `Base friction angle δ = ${f(ab.delta, 1)}° (entered)`));
    // EN 1997-1, 6.5.3(10): δ_d = φ'_cv,d bei Ortbeton; DIN 1054 lässt δ = φ' zu (Prüfrunde 14.12.)
    if (a.deltaMode === 'phi') body += note(L('δ = φ wie DIN 1054 bei Ortbeton. EN 1997-1, 6.5.3(10) nennt dafür den Winkel im kritischen Zustand φ′_cv. Ist φ ein Spitzenwert (dichter Boden), unter „Reibung in der Sohlfuge“ δ = φ_cv eingeben: Das ist kleiner und liegt auf der sicheren Seite.', 'δ = φ as DIN 1054 for cast in situ concrete. EN 1997-1, 6.5.3(10) uses the critical state angle φ′_cv for this. If φ is a peak value (dense soil), enter δ = φ_cv under “Friction in the base joint”: it is smaller and on the safe side.'));
    if (ab.Ep > 0) body += eq(`K_p = \\tan^2\\left(45^\\circ + \\dfrac{\\varphi}{2}\\right) = ${f(ab.Kp, 3)},\\qquad E_p = \\tfrac{1}{2} \\cdot \\gamma \\cdot t_F^2 \\cdot K_p \\cdot b_F = 0.5 \\cdot ${f(t.gamma, 1)} \\cdot ${f(a.emb)}^2 \\cdot ${f(ab.Kp, 3)} \\cdot ${f(a.b)} ${relation(0.5 * sn(f(t.gamma, 1)) * sn(f(a.emb)) ** 2 * sn(f(ab.Kp, 3)) * sn(f(a.b)), f(ab.Ep))} ${f(ab.Ep)}${u('kN')}`);
    if (ab.blocks.length > 1) {
      body += `<table class="grid sch-grid"><thead><tr><th>${escapeHtml(L('Fundament', 'Footing'))}</th><th>H [kN]</th><th>V [kN]</th><th>H<sub>d</sub> [kN]</th><th>R<sub>h,d</sub> [kN]</th><th>η</th></tr></thead><tbody>${ab.blocks.map((b) => `<tr${b === gs ? ' class="strong"' : ''}><td>${b.name}</td><td>${f(b.H)}</td><td>${f(b.V)}</td><td>${f(b.slide.Hd)}</td><td>${f(b.slide.Rhd)}</td><td>${f(b.slide.eta, 2)}</td></tr>`).join('')}</tbody></table>`;
      body += note(L(`Massgebend ist das Fundament der Lage ${gs.name}.`, `The footing of level ${gs.name} governs.`));
    }
    body += eq(`H = R_{\\max,${gs.name}} = ${f(gs.H)}${u('kN')},\\qquad V = H \\cdot ${tA} = ${f(gs.V)}${u('kN')},\\qquad H_d = \\gamma_F \\cdot H = ${f(t.gammaF)} \\cdot ${f(gs.H)} ${relation(sn(f(t.gammaF)) * sn(f(gs.H)), f(sl.Hd))} ${f(sl.Hd)}${u('kN')}`);
    if (ab.Ep > 0) body += res(`R_{h,d} = \\dfrac{(G + V) \\cdot \\tan\\delta}{\\gamma_{R,h}} + \\dfrac{E_p}{\\gamma_{R,e}} = \\dfrac{(${f(ab.G)} + ${f(gs.V)}) \\cdot \\tan ${f(ab.delta, 1)}^\\circ}{${f(a.gRh)}} + \\dfrac{${f(ab.Ep)}}{${f(a.gRe)}} ${relation(((sn(f(ab.G)) + sn(f(gs.V))) * Math.tan((sn(f(ab.delta, 1)) * Math.PI) / 180)) / sn(f(a.gRh)) + sn(f(ab.Ep)) / sn(f(a.gRe)), f(sl.Rhd))} ${underlined(`${f(sl.Rhd)}${u('kN')}`)}`);
    else body += res(`R_{h,d} = \\dfrac{(G + V) \\cdot \\tan\\delta}{\\gamma_{R,h}} = \\dfrac{(${f(ab.G)} + ${f(gs.V)}) \\cdot \\tan ${f(ab.delta, 1)}^\\circ}{${f(a.gRh)}} ${relation(((sn(f(ab.G)) + sn(f(gs.V))) * Math.tan((sn(f(ab.delta, 1)) * Math.PI) / 180)) / sn(f(a.gRh)), f(sl.Rhd))} ${underlined(`${f(sl.Rhd)}${u('kN')}`)}`);
    body += proofLine({ label: L('Gleiten', 'Sliding'), num: sl.Hd, den: sl.Rhd, eta: sl.eta, numName: 'H_d', denName: 'R_{h,d}', digits: 1 });
    body += note(ab.Ep > 0
      ? L('G und V wirken günstig und sind ohne Beiwert angesetzt. Der Erdwiderstand vor dem eingebundenen Teil (Rankine, ohne Wandreibung, Sohle unbelastet) wird erst bei einer Verschiebung des Blocks voll wirksam; der Boden vor dem Block darf dafür nicht ausgehoben werden.', 'G and V act favourably and are taken without a factor. The passive resistance in front of the embedded part (Rankine, no wall friction, unloaded base) only develops fully when the block moves; the soil in front of the block must not be excavated.')
      : L('G und V wirken günstig und sind ohne Beiwert angesetzt. Der Erdwiderstand vor dem Block ist nicht angesetzt (er braucht Verschiebung und ist nicht sicher vorhanden); er wäre eine Reserve.', 'G and V act favourably and are taken without a factor. The passive earth resistance in front of the block is not included (it needs displacement and is not reliably present); it would be a reserve.'));
    add(L('Widerlager: Gleiten', 'Abutment: sliding'), L('Reibung in der Sohlfuge nach EN 1997-1, 6.5.3', 'friction in the base joint to EN 1997-1, 6.5.3'), body);
  }
  // Widerlager: Sohldruck (je Fundament, ausführlich das massgebende)
  {
    const gb = ab.govBear;
    const b = gb.bear;
    const al = f(geo.alpha, 1);
    let body = eq(`y_F = d_F - \\dfrac{L_s}{2} \\cdot \\cos\\alpha = ${f(a.d)} - \\dfrac{${f(geo.Ls, 3)}}{2} \\cdot \\cos ${al}^\\circ = ${f(ab.yF, 3)}${u('m')},\\qquad x_F = \\dfrac{l_F}{2} - \\dfrac{L_s}{2} \\cdot \\sin\\alpha = \\dfrac{${f(a.l)}}{2} - \\dfrac{${f(geo.Ls, 3)}}{2} \\cdot \\sin ${al}^\\circ = ${f(ab.xF, 3)}${u('m')}`);
    body += note(L('Die Steife drückt in der Mitte der Lagerfläche: y_F über der Sohlfuge, x_F von der Mitte der Sohlfläche zur Wand hin.', 'The raker presses at the centre of the bearing face: y_F above the base joint, x_F from the centre of the base towards the wall.'));
    if (ab.blocks.length > 1) {
      body += `<table class="grid sch-grid"><thead><tr><th>${escapeHtml(L('Fundament', 'Footing'))}</th><th>M [kNm]</th><th>e [m]</th><th>σ<sub>max</sub> [kN/m²]</th><th>η</th></tr></thead><tbody>${ab.blocks.map((x) => `<tr${x === gb ? ' class="strong"' : ''}><td>${x.name}</td><td>${f(x.bear.M)}</td><td>${f(x.bear.e, 3)}</td><td>${Number.isFinite(x.bear.sMax) ? f(x.bear.sMax, 1) : '∞'}</td><td>${Number.isFinite(x.bear.eta) ? f(x.bear.eta, 2) : '–'}</td></tr>`).join('')}</tbody></table>`;
      body += note(L(`Massgebend ist das Fundament der Lage ${gb.name}.`, `The footing of level ${gb.name} governs.`));
    }
    body += eq(`M = H \\cdot y_F - V \\cdot x_F = ${f(gb.H)} \\cdot ${f(ab.yF, 3)} - ${f(gb.V)} \\cdot ${f(ab.xF, 3)} ${relation(sn(f(gb.H)) * sn(f(ab.yF, 3)) - sn(f(gb.V)) * sn(f(ab.xF, 3)), f(b.M))} ${f(b.M)}${u('kNm')}`);
    body += eq(`e = \\dfrac{M}{G + V} = \\dfrac{${f(b.M)}}{${f(b.Nk)}} = ${f(b.e, 3)}${u('m')}\\quad(${b.gap ? '>' : '\\le'}\\ l_F/6 = ${f(a.l / 6, 3)}${u('m')})`);
    body += note(L(`Moment um die Mitte der Sohlfläche. e > 0: Resultierende zur wandabgewandten Seite${b.e < 0 ? ', hier zur Wand hin' : ''}.`, `Moment about the centre of the base. e > 0: resultant towards the side away from the wall${b.e < 0 ? ', here towards the wall' : ''}.`));
    body += eq(`N_d = \\gamma_F \\cdot (G + V) = ${f(t.gammaF)} \\cdot ${f(b.Nk)} ${relation(sn(f(t.gammaF)) * sn(f(b.Nk)), f(b.Nd))} ${f(b.Nd)}${u('kN')}`);
    if (!b.gap) body += res(`\\sigma_{\\max} = \\dfrac{N_d}{l_F \\cdot b_F} \\cdot \\left(1 + \\dfrac{6 \\cdot |e|}{l_F}\\right) = \\dfrac{${f(b.Nd)}}{${f(a.l)} \\cdot ${f(a.b)}} \\cdot \\left(1 + \\dfrac{6 \\cdot ${f(Math.abs(b.e), 3)}}{${f(a.l)}}\\right) ${relation((sn(f(b.Nd)) / (sn(f(a.l)) * sn(f(a.b)))) * (1 + (6 * sn(f(Math.abs(b.e), 3))) / sn(f(a.l))), f(b.sMax, 1))} ${underlined(`${f(b.sMax, 1)}${u('kN/m^2')}`)}`);
    else if (Number.isFinite(b.sMax)) body += res(`\\sigma_{\\max} = \\dfrac{2 \\cdot N_d}{3 \\cdot b_F \\cdot (l_F/2 - |e|)} = \\dfrac{2 \\cdot ${f(b.Nd)}}{3 \\cdot ${f(a.b)} \\cdot (${f(a.l / 2, 3)} - ${f(Math.abs(b.e), 3)})} ${relation((2 * sn(f(b.Nd))) / (3 * sn(f(a.b)) * (sn(f(a.l / 2, 3)) - sn(f(Math.abs(b.e), 3)))), f(b.sMax, 1))} ${underlined(`${f(b.sMax, 1)}${u('kN/m^2')}`)}`) + note(L(`Die Fuge klafft: Nur ${f(b.lc)} m der Länge l_F tragen (Dreieck).`, `The joint opens: only ${f(b.lc)} m of the length l_F bears (triangle).`));
    else body += note(L('Die Resultierende liegt ausserhalb der Sohlfläche: Das Fundament kippt.', 'The resultant lies outside the base: the footing overturns.'));
    body += given(L(`Sohlwiderstand σ_R,d = ${f(a.sigR, 1)} kN/m² (Bemessungswert, eingegeben)`, `Bearing resistance σ_R,d = ${f(a.sigR, 1)} kN/m² (design value, entered)`));
    if (Number.isFinite(b.sMax)) body += proofLine({ label: L('Sohldruck', 'Bearing pressure'), num: b.sMax, den: a.sigR, eta: b.eta, numName: '\\sigma_{\\max}', denName: '\\sigma_{R,d}', digits: 1 });
    body += note(L('Vereinfacht: alle Lasten mit γ_F, Trapez bzw. Dreieck der Sohlspannung über die Länge l_F. σ_R,d kommt aus dem Baugrundgutachten; die Tragfähigkeit des Bodens selbst (Grundbruch unter dem Fundament) rechnet die App nicht.', 'Simplified: all loads with γ_F, trapezoid or triangle of the base pressure over the length l_F. σ_R,d comes from the geotechnical report; the app does not calculate the bearing capacity of the soil itself (bearing failure below the footing).'));
    add(L('Widerlager: Sohldruck', 'Abutment: bearing pressure'), L('Ausmitte und grösste Sohlspannung', 'eccentricity and largest base pressure'), body);
  }
  // RB2: Widerlager – Ausmitte (klaffende Fuge) nach DIN EN 1997-1 mit NA (DIN 1054:2010, A 6.6.5), charakteristisch
  {
    const ge = ab.govEcc;
    const c = ge.ecc;
    let body = '';
    if (ab.blocks.length > 1) body += note(L(`Massgebend ist das Fundament der Lage ${ge.name}.`, `The footing of level ${ge.name} governs.`));
    body += given(L(`Ständig ist der Erddruck aus dem Boden, die Auflast ist veränderlich: Anteil e_1 / e_ah = ${f(r.e1)} / ${f(r.eah)} = ${f(c.rG, 3)}`, `The earth pressure from the soil is permanent, the surcharge is variable: share e_1 / e_ah = ${f(r.e1)} / ${f(r.eah)} = ${f(c.rG, 3)}`));
    body += eq(`H_G = H \\cdot \\dfrac{e_1}{e_{ah}} = ${f(ge.H)} \\cdot ${f(c.rG, 3)} ${relation(sn(f(ge.H)) * sn(f(c.rG, 3)), f(c.HG))} ${f(c.HG)}${u('kN')},\\qquad V_G = H_G \\cdot \\tan\\alpha = ${f(c.HG)} \\cdot \\tan ${f(geo.alpha, 1)}^\\circ ${relation(sn(f(c.HG)) * Math.tan((sn(f(geo.alpha, 1)) * Math.PI) / 180), f(c.VG))} ${f(c.VG)}${u('kN')}`);
    body += eq(`e_G = \\dfrac{H_G \\cdot y_F - V_G \\cdot x_F}{G + V_G} = \\dfrac{${f(c.HG)} \\cdot ${f(ab.yF, 3)} - ${f(c.VG)} \\cdot ${f(ab.xF, 3)}}{${f(ab.G)} + ${f(c.VG)}} ${relation((sn(f(c.HG)) * sn(f(ab.yF, 3)) - sn(f(c.VG)) * sn(f(ab.xF, 3))) / (sn(f(ab.G)) + sn(f(c.VG))), f(c.eG, 3))} ${f(c.eG, 3)}${u('m')}`);
    body += proofLine({ label: L('ständige Lasten: keine klaffende Fuge', 'permanent loads: no gaping joint'), num: Math.abs(c.eG), den: c.lim1, numName: '|e_G|', denName: 'l_F/6', digits: 3 });
    body += proofLine({ label: L('alle Lasten: Fuge höchstens bis zum Schwerpunkt offen', 'all loads: joint open at most to the centroid'), num: Math.abs(c.e), den: c.lim2, numName: '|e|', denName: 'l_F/3', digits: 3 });
    body += note(L('Nachweis der Ausmitte mit charakteristischen Lasten nach DIN EN 1997-1 mit Nationalem Anhang (DIN 1054:2010, A 6.6.5): unter ständigen Lasten keine klaffende Fuge (e ≤ l_F/6), unter allen Lasten die Sohlfläche mindestens bis zum Schwerpunkt überdrückt (e ≤ l_F/3). EN 1997-1, 6.5.4 verlangt bei e > l_F/3 besondere Vorkehrungen. e aus dem Schritt Sohldruck; der Erdwiderstand vor dem Fundament ist nicht angesetzt.', 'Eccentricity check with characteristic loads to EN 1997-1 with the German National Annex (DIN 1054:2010, A 6.6.5): under permanent loads no gaping joint (e ≤ l_F/6), under all loads the base compressed at least up to its centroid (e ≤ l_F/3). EN 1997-1, 6.5.4 requires special precautions for e > l_F/3. e from the bearing pressure step; the passive earth resistance in front of the footing is not included.'));
    add(L('Widerlager: Ausmitte', 'Abutment: eccentricity'), L('klaffende Fuge, Kippen', 'gaping joint, overturning'), body);
  }
}

// Grundbruch nach Skempton: [Titel, Hinweis, Inhalt]; b = Grabenbreite der Rechnung (Verbaubox: aussen)
function heaveStep(t, r) {
  const hv = r.heave;
  const th = t.heave;
  const bText = r.box ? L(`b = ${f(hv.b)} m (Grabenbreite aussen)`, `b = ${f(hv.b)} m (trench width outside)`) : r.pit ? L(`b = B = ${f(hv.b)} m (Breite der Baugrube)`, `b = B = ${f(hv.b)} m (pit width)`) : `b = ${f(hv.b)} m`;
  let body = given(L(`Scherfestigkeit c = ${f(th.c, 1)} kN/m², t = h = ${f(t.h)} m, ${bText}, Last auf der Sohle q = ${f(th.q, 1)} kN/m²`, `Shear strength c = ${f(th.c, 1)} kN/m², t = h = ${f(t.h)} m, ${bText}, load on the base q = ${f(th.q, 1)} kN/m²`));
  if (th.ncMode === 'skempton') body += eq(hv.ratio < 2.5 ? `N_c = 5 \\cdot \\left(1 + 0.2 \\cdot \\dfrac{t}{b}\\right) = 5 \\cdot \\left(1 + 0.2 \\cdot \\dfrac{${f(t.h)}}{${f(hv.b)}}\\right) = ${f(hv.Nc, 2)}` : `\\dfrac{t}{b} = ${f(hv.ratio, 2)} \\ge 2.5:\\quad N_c = 7.5`);
  else body += given(L(`N_c = ${f(hv.Nc, 2)} (eingegeben)`, `N_c = ${f(hv.Nc, 2)} (entered)`));
  const Fs = hv.ok ? f(hv.F, 2) : fBelow(hv.F, hv.Freq);
  body += res(`F = \\dfrac{N_c \\cdot c}{\\gamma \\cdot t + p - q} = \\dfrac{${f(hv.Nc, 2)} \\cdot ${f(th.c, 1)}}{${f(t.gamma, 1)} \\cdot ${f(t.h)} + ${f(t.p, 1)} - ${f(th.q, 1)}} ${Number.isFinite(hv.F) && hv.ok ? relation((sn(f(hv.Nc, 2)) * sn(f(th.c, 1))) / (sn(f(t.gamma, 1)) * sn(f(t.h)) + sn(f(t.p, 1)) - sn(f(th.q, 1))), Fs) : '='} ${underlined(Number.isFinite(hv.F) ? Fs : '\\infty')}`);
  if (Number.isFinite(hv.F)) body += proofLine({ label: L('Grundbruch', 'Base heave'), num: hv.Freq, den: Fs, eta: hv.Freq / hv.F, numName: `F_{${ERF()}}`, denName: 'F', digits: 2 });
  else body += note(L('Die Last auf der Sohle ist mindestens so gross wie γ · t + p: Nichts treibt die Sohle hoch, ein Grundbruch tritt nicht auf.', 'The load on the base is at least γ · t + p: nothing drives the base up, base heave does not occur.'));
  body += note(L('Nur bei weichen bindigen Böden nötig (Reibungswinkel unter 25°). N_c nach Skempton für einen langen Graben.', 'Only needed for soft cohesive soils (friction angle below 25°). N_c after Skempton for a long trench.'));
  return [L('Grundbruch nach Skempton', 'Base heave after Skempton'), L('Sohle bricht unter dem Gewicht der seitlichen Erdmassen auf', 'the base heaves under the weight of the soil beside the trench'), body];
}

// ---------- Verbaubox ----------

const boxName = (sys) => L(...sys.name);
const plateName = (p) => (p.kind === 'base' ? L('Grundplatte', 'Base plate') : L('Aufsatzplatte', 'Top plate'));
const strutName = (s) => L(...s.name);
// Quelle einer Tabelle: „SBH … (04/2020), S. 46–47“
const docRef = (doc, page) => `${docLabel(doc, true)}${page ? `, ${pageRef(page)}` : ''}`;

function boxSteps(t, r, add) {
  const b = r.box;
  const sys = b.sys;
  const doc = BOX_DOCS[sys.doc];
  // Platten gegen den Erddruck
  {
    let body = given(L(`${boxName(sys)}: Plattenlänge L = ${f(b.len.L)} m${b.len.Lc ? ` (Rohrdurchlasslänge L_c = ${f(b.len.Lc)} m)` : ''}, Grundplatte H = ${f(b.base.H)} m (Rohrdurchlasshöhe h_c = ${f(b.base.hc)} m)${t.box.top > 0 ? `, Aufsatzplatte ${f(t.box.top)} m` : ''}, Plattendicke ${b.d} mm`, `${boxName(sys)}: plate length L = ${f(b.len.L)} m${b.len.Lc ? ` (pipe clearance length L_c = ${f(b.len.Lc)} m)` : ''}, base plate H = ${f(b.base.H)} m (pipe clearance height h_c = ${f(b.base.hc)} m)${t.box.top > 0 ? `, top plate ${f(t.box.top)} m` : ''}, plate thickness ${b.d} mm`));
    body += given(L(`Platten von der Sohle bis ${f(b.stack)} m hoch, ${b.over >= 0 ? `${f(b.over)} m über Gelände` : `${f(-b.over)} m unter Gelände`}; Erddruck e_ah = ${f(r.eah)} kN/m² auf die ganze Plattenfläche unter Gelände`, `Plates from the base up to ${f(b.stack)} m, ${b.over >= 0 ? `${f(b.over)} m above ground` : `${f(-b.over)} m below ground`}; earth pressure e_ah = ${f(r.eah)} kN/m² on the whole plate area below ground`));
    if (b.gammaFloor) body += note(L(`γ_F = ${f(t.gammaF)} &lt; ${f(b.gammaF, 1)}: Der zulässige Erddruck des Herstellers ist R_k / ${f(b.gammaF, 1)}. Ein kleinerer Lastbeiwert hebt ihn nicht an – gerechnet mit γ_F = ${f(b.gammaF, 1)} (gleich e_ah ≤ R_k / ${f(b.gammaF, 1)}).`, `γ_F = ${f(t.gammaF)} &lt; ${f(b.gammaF, 1)}: the manufacturer’s permissible earth pressure is R_k / ${f(b.gammaF, 1)}. A smaller load factor does not raise it – calculated with γ_F = ${f(b.gammaF, 1)} (same as e_ah ≤ R_k / ${f(b.gammaF, 1)}).`));
    body += res(`e_d = \\gamma_F \\cdot e_{ah} = ${f(b.gammaF)} \\cdot ${f(r.eah)} ${relation(sn(f(b.gammaF)) * sn(f(r.eah)), f(b.ed))} ${underlined(`${f(b.ed)}${u('kN/m^2')}`)}`);
    for (const p of b.plates) {
      if (!p.loaded) {
        body += note(L(`${plateName(p)} ${f(p.H)} m: ganz über Gelände, ohne Erddruck.`, `${plateName(p)} ${f(p.H)} m: entirely above ground, no earth pressure.`));
        continue;
      }
      body += given(L(`${plateName(p)} ${f(p.H)} m: R_k = ${f(p.Rk, 1)} kN/m² nach Tabelle (zulässiger Erddruck R_k / 1.5 = ${f(p.zul, 1)} kN/m²)`, `${plateName(p)} ${f(p.H)} m: R_k = ${f(p.Rk, 1)} kN/m² from the table (permissible earth pressure R_k / 1.5 = ${f(p.zul, 1)} kN/m²)`));
      body += proofLine({ label: plateName(p), num: b.ed, den: p.Rk, eta: p.eta, numName: 'e_d', denName: 'R_k', digits: 1 });
    }
    const perH = sys.base.length > 1 && b.len.Rk.all === undefined && b.len.Rk.base === undefined;
    body += note(L(`R_k: charakteristischer Systemwiderstand je Plattenlänge${perH ? ' und Plattenhöhe' : ''}, aus ${docRef(doc, sys.page)}.${sys.rkNote ? ` ${sys.rkNote[0]}.` : ''}`, `R_k: characteristic system resistance per plate length${perH ? ' and plate height' : ''}, from ${docRef(doc, sys.page)}.${sys.rkNote ? ` ${sys.rkNote[1]}.` : ''}`));
    add(L('Platten der Verbaubox', 'Plates of the trench box'), L('Erddruck als Rechteck auf die Platte, Widerstand nach Herstellertabelle', 'earth pressure as a rectangle on the plate, resistance from the manufacturer table'), body);
  }
  // Streben bzw. Spindeln
  {
    const set = BOX_STRUTS[sys.struts];
    const sdoc = BOX_DOCS[set.doc];
    const s = b.strut;
    const maxStack = Math.max(...sys.base.map((x) => x.H)) + (sys.top.length ? Math.max(...sys.top) : 0);
    let body = given(L(`Lichte Breite zwischen den Platten (Arbeitsbreite) b = ${f(t.width)} m, Grabenbreite aussen etwa b + ${f(sys.gb)} = ${f(b.gb)} m`, `Clear width between the plates (working width) b = ${f(t.width)} m, trench width outside about b + ${f(sys.gb)} = ${f(b.gb)} m`));
    body += res(`\\text{${escapeHtml(strutName(s))}}:\\quad ${f(s.bc[0])} \\le b = ${f(t.width)} \\le ${f(s.bc[1])}${u('m')}`);
    if (s.Fzul !== null) body += given(L(`Zulässige Druckkraft nach Tabelle: F_zul = ${f(s.Fzul, 1)} kN${Array.isArray(s.F) ? ` (Tabelle: ${f(s.F[0], 1)} kN bei ${f(s.bc[0])} m bis ${f(s.F[1], 1)} kN bei ${f(s.bc[1])} m, ohne Zwischenwerte – es gilt der kleinere Wert)` : ''}`, `Permissible compression from the table: F_lim = ${f(s.Fzul, 1)} kN${Array.isArray(s.F) ? ` (table: ${f(s.F[0], 1)} kN at ${f(s.bc[0])} m to ${f(s.F[1], 1)} kN at ${f(s.bc[1])} m, no values in between – the smaller one applies)` : ''}`));
    if (b.struts.length > 1) body += note(L(`Passt auch: ${b.struts.slice(1).map((x) => strutName(x)).join(', ')}. Gewählt ist die mit der grössten zulässigen Kraft.`, `Also fits: ${b.struts.slice(1).map((x) => strutName(x)).join(', ')}. The one with the largest permissible force is chosen.`));
    body += note(L(`Strebenkraft nicht nachgewiesen: Die Unterlagen nennen die zulässige Kraft je Länge, aber nicht, wie sich der Erddruck auf die Streben verteilt und wo sie über die Plattenhöhe sitzen. Streben aus ${docRef(sdoc, set.page)}.`, `Strut force not checked: the documents give the permissible force per length, but not how the earth pressure is shared between the struts or where they sit over the plate height. Struts from ${docRef(sdoc, set.page)}.`));
    body += note(L(`Einbautiefe: „${escapeHtml(sys.depth.quote)}“ (${docRef(BOX_DOCS[sys.depth.doc], sys.depth.page)}), hier h = ${f(t.h)} m${sys.maxDepth > maxStack + 1e-9 ? `; die App rechnet mit einer Aufsatzplatte, also bis ${f(maxStack)} m` : ''}.`, `Installation depth: “${escapeHtml(sys.depth.en || sys.depth.quote)}” (${sys.depth.en ? `translated, German original “${escapeHtml(sys.depth.quote)}”, ` : ''}${docRef(BOX_DOCS[sys.depth.doc], sys.depth.page)}), here h = ${f(t.h)} m${sys.maxDepth > maxStack + 1e-9 ? `; the app uses one top plate, so up to ${f(maxStack)} m` : ''}.`));
    add(L('Streben der Verbaubox', 'Struts of the trench box'), L('Typ nach der lichten Breite', 'type from the clear width'), body);
  }
}

// ---------- Kurzergebnis ----------

// Karte „Ergebnis“ wie beim Schalungsdruck (result-kit.js): Kopf mit Gesamturteil, Gruppen Boden, Kräfte, Bauteile,
// dann die Nachweiszeilen. warnings: Zahl der Warnungen aus trenchMessages (steht im Kopf)
export function trenchSummaryHtml(model, r, { warnings = 0 } = {}) {
  const t = model.trench;
  if (r.box) return boxSummaryHtml(t, r, warnings);
  const U = units(r);
  const w = r.wall;
  const g = r.waler.gov;
  const soilPanel = soilPanelOf(r);
  const req = L('erf', 'req');

  if (r.pit) return pitSummaryHtml(t, r, warnings);
  const forceRows = [{ cap: `${L('Lagerkräfte der Wand', 'Wall reactions')} · ${U.per}` }, ...w.levels.map((lv) => ({ name: `${L('Lage', 'Level')} ${lv.name}`, value: `${f(lv.R)} ${U.R}`, ...(w.opp ? { sub: `${L('Gegenwand', 'opposite wall')} ${f(lv.Ropp)} ${U.R}` } : {}) }))];
  const sk = r.strut.kind;
  // Kanalstrebe: Nachweis mit der Kraft ohne γ_F (Gebrauchslast)
  const forcePanel = panel(L('Kräfte', 'Forces'), { main: sk === 'channel'
    ? { sym: 'N', label: subs(L('Spriesskraft (ohne γ_F)', 'Strut force (without γ_F)')), value: f(r.strut.gov.strut.N), unit: 'kN', sub: `${L('Lage', 'level')} ${r.strut.gov.name}` }
    : { sym: 'N<sub>d</sub>', label: L('Spriesskraft', 'Strut force'), value: f(r.strut.Nd), unit: 'kN', sub: `${L('Lage', 'level')} ${r.strut.gov.name}` }, rows: forceRows });
  const strutSub = sk === 'channel'
    ? `N = ${f(r.strut.gov.strut.N)} kN · F<sub>${L('zul', 'lim')}</sub> = ${f(r.strut.res.Fzul, 1)} kN · L = ${f(r.strut.L)} m`
    : sk === 'prop' ? L('als Spriess nicht zugelassen', 'not permitted as a strut')
    : sk === 'timber' ? `N<sub>d</sub> = ${f(r.strut.Nd)} kN · l<sub>K</sub> = ${f(r.strut.Lk)} m · C24`
    : `N<sub>d</sub> = ${f(r.strut.Nd)} kN · ${L('Lage', 'level')} ${r.strut.gov.name}`;

  const partPanel = panel(L('Bauteile', 'Members'), { rows: [
    { name: r.soldier ? L('Träger', 'Soldier pile') : L('Wand', 'Wall'), value: escapeHtml(w.name), sub: `M<sub>max</sub> = ${f(w.M)} ${U.M} · W<sub>${req}</sub> = ${f(cm3(w.Wreq), 1)} ${U.Wtxt}` },
    { name: L('Longarine', 'Waler'), value: `${r.waler.count > 1 ? `${r.waler.count} × ` : ''}${escapeHtml(t.waler.profile)}`, sub: `M<sub>max</sub> = ${f(g.waler.M)} kNm · ${L('Lage', 'level')} ${g.name}` },
    { name: sk === 'channel' ? L('Kanalstrebe', 'Trench strut') : sk === 'prop' ? L('Deckenstütze', 'Slab prop') : sk === 'timber' ? L('Holzspriess', 'Timber strut') : L('Spriess', 'Strut'), value: escapeHtml(sk === 'timber' ? timberName(r.strut.name) : r.strut.name), sub: strutSub },
  ] });

  const { checks, caution } = trenchChecks(model, r);
  return resultHtml({ checks, head: { warnings, caution }, panels: [soilPanel, forcePanel, partPanel] });
}

// Baugrube: Boden, Kräfte (Steife, Widerlager), Bauteile; Nachweise mit Gleiten und Sohldruck
function pitSummaryHtml(t, r, warnings) {
  const U = units(r);
  const w = r.wall;
  const g = r.waler.gov;
  const sg = r.strut.gov;
  const ab = r.abut;
  const req = L('erf', 'req');
  const forceRows = [{ cap: `${L('Lagerkräfte der Wand', 'Wall reactions')} · ${U.per}` }, ...w.levels.map((lv) => ({ name: `${L('Lage', 'Level')} ${lv.name}`, value: `${f(lv.R)} ${U.R}`, sub: `α = ${f(lv.rake.alpha, 1)}° · l = ${f(lv.rake.L)} m` })),
    { cap: L('Fundamente je Steife', 'Footings per raker') },
    ...ab.blocks.map((b) => ({ name: `${L('Fundament', 'Footing')} ${b.name}`, value: `H ${f(b.H)} · V ${f(b.V)} kN`, sub: `c = ${f(b.c)} m · e = ${f(b.bear.e, 3)} m` }))];
  const forcePanel = panel(L('Kräfte', 'Forces'), { main: { sym: 'N<sub>d</sub>', label: L('Steifenkraft', 'Raker force'), value: f(r.strut.Nd), unit: 'kN', sub: `${L('Lage', 'level')} ${sg.name}` }, rows: forceRows });
  const a = t.abut;
  const partPanel = panel(L('Bauteile', 'Members'), { rows: [
    { name: r.soldier ? L('Träger', 'Soldier pile') : L('Wand', 'Wall'), value: escapeHtml(w.name), sub: `M<sub>max</sub> = ${f(w.M)} ${U.M} · W<sub>${req}</sub> = ${f(cm3(w.Wreq), 1)} ${U.Wtxt}` },
    { name: L('Longarine', 'Waler'), value: `${r.waler.count > 1 ? `${r.waler.count} × ` : ''}${escapeHtml(t.waler.profile)}`, sub: `M<sub>max</sub> = ${f(g.waler.M)} kNm · ${L('Lage', 'level')} ${g.name}` },
    { name: L('Schrägsteife', 'Raker'), value: escapeHtml(r.strut.name), sub: `N<sub>d</sub> = ${f(r.strut.Nd)} kN · l<sub>K</sub> = ${f(sg.rake.Lk)} m` },
    { name: ab.blocks.length > 1 ? L(`${ab.blocks.length} Fundamente je`, `${ab.blocks.length} footings each`) : L('Fundament', 'Footing'), value: `${f(a.l)} × ${f(a.b)} × ${f(a.d)} m`, sub: `G = ${f(ab.G)} kN · ${Number.isFinite(ab.bear.sMax) ? `σ<sub>max</sub> = ${f(ab.bear.sMax, 1)} kN/m²` : L('kippt (e > l<sub>F</sub>/2)', 'overturns (e > l<sub>F</sub>/2)')}` },
  ] });
  const { checks, caution } = trenchChecks({ trench: t }, r);
  return resultHtml({ checks, head: { warnings, caution }, panels: [soilPanelOf(r), forcePanel, partPanel] });
}

// Nachweise des Grabenverbaus: { checks, caution } wie in der Karte (trenchSummaryHtml) – eine Liste für die Anzeige und
// für das Gesamturteil in results.js verdict() (Rechenrunde 24.12., K2). part: Platz in fixit.js, zu dem der Nachweis
// gehört (ohne: Gleiten, Sohldruck, Ausmitte, Grundbruch, Lager auf Zug – dafür tauscht der Knopf kein Teil), help: was hilft.
export function trenchChecks(model, r) {
  const t = model.trench;
  if (r.box) {
    const b = r.box;
    const checks = b.plates.filter((p) => p.loaded).map((p) => ({ title: L(`${plateName(p)} (Erddruck)`, `${plateName(p)} (earth pressure)`), eta: p.eta, state: state(p.eta) }));
    if (r.heave) checks.push(heaveCheck(r));
    // L-2 (Rechenrunde 24.12.): Die Strebe ist nicht nachgewiesen (Strebenkraft bleibt ungerechnet) – „!“ statt ✓
    return { checks: tag(checks, ['box', 'box']), caution: L('Nicht nachgewiesen: Strebe der Verbaubox (die Strebenkraft rechnet die App nicht)', 'Not checked: strut of the trench box (the app does not calculate the strut force)') };
  }
  const w = r.wall;
  const g = r.waler.gov;
  if (r.pit) {
    const sg = r.strut.gov;
    const ab = r.abut;
    const checks = [
      { title: r.soldier ? L('Rühlwandträger (Biegung)', 'Soldier pile (bending)') : L(`${sheetWord(t).de} (Biegung)`, `${capFirst(sheetWord(t).en)} (bending)`), eta: w.eta, state: state(w.eta) },
      { title: L('Longarine (Biegung)', 'Waler (bending)'), eta: g.waler.eta, state: state(g.waler.eta), govern: L(`Lage ${g.name}`, `level ${g.name}`) },
      { title: r.strut.buckling ? L('Schrägsteife (Knicken)', 'Raker (buckling)') : L('Schrägsteife (Druck)', 'Raker (compression)'), eta: r.strut.res.unsupported ? NaN : r.strut.eta, state: state(r.strut.eta), verdict: r.strut.res.unsupported ? L('✕ nicht nachweisbar', '✕ cannot be checked') : '', bar: !r.strut.res.unsupported, govern: L(`Lage ${sg.name}`, `level ${sg.name}`) },
      // ohne endliche Ausnutzung (Fundament kippt, kein Gleitwiderstand) statt „– %“ ein Wort, ohne Balken (Runde 2, Optik)
      { title: L('Widerlager (Gleiten)', 'Abutment (sliding)'), eta: Number.isFinite(ab.slide.eta) ? ab.slide.eta : NaN, state: state(ab.slide.eta), ...(Number.isFinite(ab.slide.eta) ? {} : { verdict: L('✕ kein Gleitwiderstand', '✕ no sliding resistance'), bar: false }), ...(ab.blocks.length > 1 ? { govern: L(`Fundament ${ab.govSlide.name}`, `footing ${ab.govSlide.name}`) } : {}) },
      { title: L('Widerlager (Sohldruck)', 'Abutment (bearing pressure)'), eta: Number.isFinite(ab.bear.eta) ? ab.bear.eta : NaN, state: state(ab.bear.eta), ...(Number.isFinite(ab.bear.eta) ? {} : { verdict: L('✕ Fundament kippt', '✕ footing overturns'), bar: false }), ...(ab.blocks.length > 1 ? { govern: L(`Fundament ${ab.govBear.name}`, `footing ${ab.govBear.name}`) } : {}) },
      // RB2: Ausmitte (klaffende Fuge) nach DIN 1054, A 6.6.5
      { title: L('Widerlager (Ausmitte)', 'Abutment (eccentricity)'), eta: ab.ecc.eta, state: state(ab.ecc.eta), ...(ab.blocks.length > 1 ? { govern: L(`Fundament ${ab.govEcc.name}`, `footing ${ab.govEcc.name}`) } : {}) },
    ];
    const sup = supportCheck(r);
    if (sup) checks.push(sup);
    if (r.heave) checks.push(heaveCheck(r));
    return { checks: tag(checks, [r.soldier ? 'post' : 'sheet', 'twaler', 'strut'], ['', '', '', 'slide', 'bear', 'ecc']), caution: '' };
  }
  const sk = r.strut.kind;
  const checks = [
    { title: r.soldier ? L('Rühlwandträger (Biegung)', 'Soldier pile (bending)') : L(`${sheetWord(t).de} (Biegung)`, `${capFirst(sheetWord(t).en)} (bending)`), eta: w.eta, state: state(w.eta) },
    { title: L('Longarine (Biegung)', 'Waler (bending)'), eta: g.waler.eta, state: state(g.waler.eta), govern: L(`Lage ${g.name}`, `level ${g.name}`) },
    sk === 'channel' ? { title: L('Kanalstrebe (Gebrauchslast)', 'Trench strut (working load)'), eta: r.strut.eta, state: state(r.strut.eta), govern: L(`Lage ${r.strut.gov.name}`, `level ${r.strut.gov.name}`) }
    : sk === 'prop' ? { title: L('Spriess (Deckenstütze)', 'Strut (slab prop)'), eta: NaN, state: 'bad', verdict: L('✕ waagrecht nicht zugelassen', '✕ not permitted horizontally') }
    : sk === 'timber' ? { title: L('Holzspriess (Knicken)', 'Timber strut (buckling)'), eta: r.strut.eta, state: state(r.strut.eta), govern: L(`Lage ${r.strut.gov.name}`, `level ${r.strut.gov.name}`) }
    : { title: r.strut.buckling ? L('Spriess (Knicken)', 'Strut (buckling)') : L('Spriess (Druck)', 'Strut (compression)'), eta: r.strut.res.unsupported ? NaN : r.strut.eta, state: state(r.strut.eta), verdict: r.strut.res.unsupported ? L('✕ nicht nachweisbar', '✕ cannot be checked') : '', bar: !r.strut.res.unsupported, govern: L(`Lage ${r.strut.gov.name}`, `level ${r.strut.gov.name}`) },
  ];
  const sup = supportCheck(r);
  if (sup) checks.push(sup);
  if (r.heave) checks.push(heaveCheck(r));
  // Geneigte Spriesse: System verschieblich – „!“ statt ✓ (Rechenrunde 24.12. (2), Punkt 1)
  const caution = w.opp ? L('Nicht nachgewiesen: geneigte Spriesse – System verschieblich, Erddruckumlagerung und Querkraft V = H · tan α am Spriessende', 'Not checked: inclined struts – system can sway, earth pressure redistribution and shear V = H · tan α at the strut end') : '';
  return { checks: tag(checks, [r.soldier ? 'post' : 'sheet', 'twaler', 'strut']), caution };
}

// Platz (fixit.js) und Rat je Nachweis, in der Reihenfolge der Liste: Wand, Longarine, Spriess; der Rest ohne Platz
const CHECK_HELP = {
  slide: () => L('Fundament grösser oder schwerer, tiefer einbinden oder die Steifen flacher stellen', 'make the footing larger or heavier, embed it deeper or set the rakers flatter'),
  bear: () => L('Fundament länger oder breiter wählen', 'choose a longer or wider footing'),
  ecc: () => L('Fundament länger wählen', 'choose a longer footing'),
  support: () => L('Lagen anders verteilen', 'rearrange the levels'),
  heave: () => L('weniger tief ausheben, Auflast verkleinern oder die Wand tiefer einbinden', 'excavate less deep, reduce the surcharge or embed the wall deeper'),
};
function tag(checks, parts, keys = []) {
  checks.forEach((c, i) => {
    const key = c.key || keys[i] || '';
    if (!key && parts[i]) c.part = parts[i];
    if (CHECK_HELP[key]) c.help = CHECK_HELP[key]();
  });
  return checks;
}

// RA8/RB1: Zug in einer Lage, im Spriess oder am Fuss – das Rechenmodell (Lager auf Druck) gilt dann nicht mehr.
// Statt nur einer Warnung eine Nachweiszeile ✕, damit das Urteil oben nicht „✓ Alle … erfüllt“ zeigt.
const supportCheck = (r) => {
  const where = [];
  for (const x of r.warnings) {
    if (x.kind === 'tension') where.push(x.opp ? L(`Lage ${x.level} (Gegenwand)`, `level ${x.level} (opposite wall)`) : L(`Lage ${x.level}`, `level ${x.level}`));
    else if (x.kind === 'strutLift') where.push(L(`Lage ${x.level} S${x.strut}`, `level ${x.level} S${x.strut}`));
    else if (x.kind === 'footTension') where.push(x.opp ? L('Fuss (Gegenwand)', 'toe (opposite wall)') : L('Fuss', 'toe'));
  }
  if (!where.length) return null;
  return { key: 'support', title: L('Lager nur auf Druck', 'Supports in compression only'), eta: NaN, state: 'bad', verdict: L('✕ Zug, Rechnung gilt nicht', '✕ tension, model not valid'), bar: false, govern: [...new Set(where)].join(', ') };
};

const heaveCheck = (r) => {
  const eta = Number.isFinite(r.heave.F) ? r.heave.Freq / r.heave.F : 0;
  return { key: 'heave', title: L('Grundbruch (F ≥ F_erf)', 'Base heave (F ≥ F_req)').replace('F_erf', 'F<sub>erf</sub>').replace('F_req', 'F<sub>req</sub>'), eta, state: state(eta) };
};

function soilPanelOf(r) {
  const req = L('erf', 'req');
  const rows = [{ name: `K<sub>ah</sub> · ${L('Erddruckbeiwert', 'Earth pressure coefficient')}`, value: f(r.Kah, 3) }, { name: `E<sub>ah</sub> = e<sub>ah</sub> · h`, value: `${f(r.Eah)} kN/m` }];
  if (r.heave) rows.push({ name: L('Grundbruch', 'Base heave'), value: `F = ${Number.isFinite(r.heave.F) ? (r.heave.ok ? f(r.heave.F) : fBelow(r.heave.F, r.heave.Freq)) : '∞'}`, sub: `N<sub>c</sub> = ${f(r.heave.Nc)} · F<sub>${req}</sub> = ${f(r.heave.Freq)}` });
  return panel(L('Boden', 'Soil'), { main: { sym: 'e<sub>ah</sub>', label: L('Erddruck nach Lehmann', 'Earth pressure after Lehmann'), value: f(r.eah), unit: 'kN/m²' }, rows });
}

// Verbaubox: Boden, Platten (e_d gegen R_k), System (Platten, Strebe, Breiten); Nachweise je belastete Platte
function boxSummaryHtml(t, r, warnings) {
  const b = r.box;
  const plateRows = b.plates.map((p) => ({ name: `${plateName(p)} ${f(p.H)} m`, value: p.loaded ? `R<sub>k</sub> = ${f(p.Rk, 1)} kN/m²` : L('über Gelände', 'above ground'), sub: p.loaded ? `${L('zulässig', 'permissible')} ${f(p.zul, 1)} kN/m²` : '' }));
  const platePanel = panel(L('Platten', 'Plates'), { main: { sym: 'e<sub>d</sub>', label: L('Bemessungserddruck', 'Design earth pressure'), value: f(b.ed), unit: 'kN/m²', sub: `γ<sub>F</sub> · e<sub>ah</sub> = ${f(b.gammaF)} · ${f(r.eah)}${b.gammaFloor ? L(' (mindestens 1.5)', ' (at least 1.5)') : ''}` }, rows: plateRows });
  const s = b.strut;
  const sysPanel = panel(L('System', 'System'), { rows: [
    { name: L('Verbaubox', 'Trench box'), value: escapeHtml(boxName(b.sys)), sub: `L = ${f(b.len.L)} m · H = ${f(b.base.H)}${t.box.top > 0 ? ` + ${f(t.box.top)}` : ''} m · d = ${b.d} mm` },
    { name: L('Strebe', 'Strut'), value: escapeHtml(strutName(s)), sub: s.Fzul !== null ? `F<sub>${L('zul', 'lim')}</sub> = ${f(s.Fzul, 1)} kN · ${L('nicht nachgewiesen', 'not checked')}` : L('keine zulässige Kraft in der Unterlage', 'no permissible force in the documentation') },
    { name: L('Breite', 'Width'), value: `b = ${f(t.width)} m`, sub: `${L('Grabenbreite aussen', 'trench width outside')} ≈ ${f(b.gb)} m` },
  ] });
  const { checks, caution } = trenchChecks({ trench: t }, r);
  return resultHtml({ checks, head: { warnings, caution }, panels: [soilPanelOf(r), platePanel, sysPanel] });
}

// ---------- Hinweise ----------

export function trenchMessages(model, r) {
  const t = model.trench;
  if (r.box) return boxMessages(t, r);
  const out = [];
  for (const x of r.warnings) {
    if (x.kind === 'inclined') out.push({ kind: 'warn', path: 'trench.strut.alpha', soft: true, text: L(`Geneigte Spriesse (α = ${f(x.alpha, 1)}°): System verschieblich (Parallelogramm) – Erddruckumlagerung und Querkraft V = H · tan α am Spriessende nicht nachgewiesen. Die Gegenwand ist mit den um ${f(x.drop)} m tieferen Lagen mitgerechnet, je Nachweis gilt der grössere Wert beider Wände. Wenn möglich waagrecht einbauen (α = 0).`, `Inclined struts (α = ${f(x.alpha, 1)}°): the system can sway (parallelogram) – earth pressure redistribution and shear V = H · tan α at the strut end not checked. The opposite wall is calculated with the levels ${f(x.drop)} m deeper, each check uses the larger value of both walls. Install horizontally if possible (α = 0).`) });
    if (x.kind === 'footTension' && x.opp) { out.push({ kind: 'warn', path: 'trench.strut.alpha', text: L(`Der Fuss der Gegenwand bekommt Zug (R_F,G = ${fx(x.R)} kN/m): Mit den tieferen Lagen der geneigten Spriesse zieht die Wand an der Sohle vom Boden weg. Neigung kleiner oder die unterste Lage höher setzen.`, `The toe of the opposite wall gets tension (R_F,G = ${fx(x.R)} kN/m): with the deeper levels of the inclined struts the wall pulls away from the soil at the base. Reduce the inclination or move the lowest level up.`) }); continue; }
    if (x.kind === 'tension' && x.opp) { out.push({ kind: 'warn', path: 'trench.strut.alpha', text: L(`Lage ${x.level} bekommt an der Gegenwand Zug (dort ${f(x.z)} m tief, R_G = ${fx(x.R)} kN/m): Die Wand zieht von der Longarine weg, ein Spriess kann das nicht halten. Neigung kleiner oder Lagen anders verteilen.`, `Level ${x.level} gets tension on the opposite wall (${f(x.z)} m deep there, R_G = ${fx(x.R)} kN/m): the wall pulls away from the waler, a strut cannot hold that. Reduce the inclination or rearrange the levels.`) }); continue; }
    if (x.kind === 'footTension') out.push({ kind: 'warn', text: L(`Der Fuss bekommt Zug (R_F = ${fx(x.R)} kN/m): Die Wand zieht an der Sohle vom Boden weg, das kann er nicht halten. Die unterste Lage höher setzen oder den Fuss anders lagern.`, `The toe gets tension (R_F = ${fx(x.R)} kN/m): the wall pulls away from the soil at the base, which the soil cannot hold. Move the lowest level up or support the toe differently.`) });
    if (x.kind === 'strutUnsupported') out.push({ kind: 'warn', path: 'trench.strut.profile', text: L(`Spriess ${x.name}: ${x.text}. Ein dickeres oder kleineres Rohr wählen.`, `Strut ${x.name}: ${x.text}. Choose a thicker or smaller tube.`) });
    if (x.kind === 'tension') out.push({ kind: 'warn', text: L(`Lage ${x.level} (${f(x.z)} m) bekommt Zug (R = ${fx(x.R)} kN/m): Die Wand zieht dort von der Longarine weg, ein Spriess kann das nicht halten. Lagen anders verteilen.`, `Level ${x.level} (${f(x.z)} m) gets tension (R = ${fx(x.R)} kN/m): the wall pulls away from the waler there, a strut cannot hold that. Rearrange the levels.`) });
  }
  // Rechenrunde 24.12. (2), Punkt 6: U-Bohlen (Larssen, VL). Das Schloss liegt in der Wandachse (Nulllinie); W je m Wand
  // gilt nur, wenn die Schlösser den Schub übertragen. EN 1993-5, 5.2.2 mindert sonst mit β_B (Wert im Nationalen
  // Anhang) – ArcelorMittal: bei Einzelbohlen und unverpressten Doppelbohlen Abminderungsfaktoren ansetzen
  // (https://sheetpiling.arcelormittal.com/node/1233). Z-Bohlen (Schloss am Flansch) und Kanaldielen (W der Einzelbohle
  // durch die Baubreite) betrifft das nicht. Nur Hinweis, keine Zahl. soft: zählt in fixit.js nicht als „prüfen“.
  // soft tragen alle Dauerhinweise, die nicht vom getauschten Teil abhängen (U-Bohlen, geneigter Spriess, Lastbeiwert
  // unter 1.5 bei Herstellerwerten): Sonst gälten sie nach einem Start mit Eingabefehler (noch keine Meldungen) bei
  // jedem Kandidaten als „neue Warnung“ und die Teilesuche fände nichts (Änderungsprüfung 24.12., Fund 2).
  if (t.wall === 'sheet' && ['LARSSEN', 'VL'].includes(t.sheet.family)) out.push({ kind: 'warn', path: 'trench.sheet.profile', soft: true, text: L(`U-Bohlen (${t.sheet.profile}): W je m Wand gilt nur bei schubfesten Schlössern (verpresst oder verschweisst). Bei Einzelbohlen und unverpressten Doppelbohlen mindert EN 1993-5, 5.2.2 das Widerstandsmoment mit β_B (Nationaler Anhang) – hier nicht abgemindert.`, `U-piles (${t.sheet.profile}): W per m of wall only applies with shear-resistant interlocks (crimped or welded). For single piles and uncrimped double piles EN 1993-5, 5.2.2 reduces the section modulus with β_B (national annex) – not reduced here.`) });
  const lifts = r.warnings.filter((x) => x.kind === 'strutLift');
  if (r.pit) {
    const ab = r.abut;
    const fn = (b) => (ab.blocks.length > 1 ? L(` (Fundament ${b.name})`, ` (footing ${b.name})`) : '');
    if (ab.slide.eta > 1 + 1e-9) out.push({ kind: 'warn', text: L(`Widerlager gleitet${fn(ab.govSlide)}: H_d = ${f(ab.slide.Hd)} kN > R_h,d = ${f(ab.slide.Rhd)} kN. Fundament schwerer oder grösser, die Steifen enger setzen (weniger Last je Fundament) oder einen Schubzahn vorsehen (nicht gerechnet).`, `Abutment slides${fn(ab.govSlide)}: H_d = ${f(ab.slide.Hd)} kN > R_h,d = ${f(ab.slide.Rhd)} kN. Make the footing heavier or larger, place the rakers closer together (less load per footing) or provide a shear key (not calculated).`) });
    // Resultierende ausserhalb der Sohlfläche: Das Fundament kippt (kein Sohldruck, Prüfrunde 14.12.)
    const tips = ab.blocks.filter((b) => !Number.isFinite(b.bear.sMax));
    for (const b of tips) out.push({ kind: 'warn', text: L(`Fundament ${b.name} kippt: Die Resultierende liegt ausserhalb der Sohlfläche (Ausmitte e = ${f(Math.abs(b.bear.e), 3)} m > l_F/2 = ${f(t.abut.l / 2, 3)} m). Fundament länger wählen oder die Lagerfläche tiefer setzen.`, `Footing ${b.name} overturns: the resultant lies outside the base (eccentricity e = ${f(Math.abs(b.bear.e), 3)} m > l_F/2 = ${f(t.abut.l / 2, 3)} m). Choose a longer footing or set the bearing face lower.`) });
    if (ab.bear.eta > 1 + 1e-9 && Number.isFinite(ab.bear.sMax)) out.push({ kind: 'warn', text: L(`Sohldruck zu gross${fn(ab.govBear)}: σ_max = ${Number.isFinite(ab.bear.sMax) ? f(ab.bear.sMax, 1) : '∞'} kN/m² > σ_R,d = ${f(t.abut.sigR, 1)} kN/m². Fundament länger oder breiter wählen.`, `Base pressure too high${fn(ab.govBear)}: σ_max = ${Number.isFinite(ab.bear.sMax) ? f(ab.bear.sMax, 1) : '∞'} kN/m² > σ_R,d = ${f(t.abut.sigR, 1)} kN/m². Choose a longer or wider footing.`) });
    for (const x of r.warnings.filter((w) => w.kind === 'abutGap' && !tips.some((b) => b.name === w.name))) out.push({ kind: 'warn', text: L(`Fundament ${x.name}: Ausmitte e = ${f(x.e, 3)} m > l_F/3 = ${f(t.abut.l / 3, 3)} m – die Sohlfuge klafft über mehr als die halbe Länge, das Fundament steht nahe am Kippen. Länger wählen.`, `Footing ${x.name}: eccentricity e = ${f(x.e, 3)} m > l_F/3 = ${f(t.abut.l / 3, 3)} m – the base joint opens over more than half the length, the footing is close to overturning. Choose a longer one.`) });
  }
  if (lifts.length) out.push({ kind: 'warn', text: L(`Spriess auf Zug (${liftList(lifts, r)}): Die Longarine zieht dort am Spriess, er hebt ab. Die Rechnung gilt dann nicht mehr. ${liftAdvice(t)}`, `Strut in tension (${liftList(lifts, r)}): the waler pulls on the strut there, it lifts off. The calculation then no longer holds. ${liftAdvice(t)}`) });
  if (r.heave && !r.heave.ok) out.push({ kind: 'warn', text: L(`Grundbruch: F = ${fBelow(r.heave.F, r.heave.Freq)} < ${f(r.heave.Freq)}. Wand tiefer einbinden, Sohle belasten oder Boden verbessern.`, `Base heave: F = ${fBelow(r.heave.F, r.heave.Freq)} < ${f(r.heave.Freq)}. Embed the wall deeper, load the base or improve the soil.`) });
  if (r.heave && t.kMode === 'phi' && t.phi >= 25) out.push({ kind: 'note', text: L(`φ = ${f(t.phi, 1)}° ≥ 25°: Der Grundbruchnachweis nach Skempton ist nur bei weichen bindigen Böden nötig.`, `φ = ${f(t.phi, 1)}° ≥ 25°: the base heave check after Skempton is only needed for soft cohesive soils.`) });
  if (!r.heave && t.kMode === 'phi' && t.phi < 25) out.push({ kind: 'note', text: L(`φ = ${f(t.phi, 1)}° < 25°: weicher bindiger Boden – Grundbruch nach Skempton nachweisen.`, `φ = ${f(t.phi, 1)}° < 25°: soft cohesive soil – check base heave after Skempton.`) });
  // Fuss frei: Kragarm nur, wenn die unterste Lage über der Sohle liegt (Prüfrunde 12.12.: der Hinweis stand auch bei
  // einer Lage an der Sohle, und bei der Rühlwand fehlte er)
  if (t.foot === 'free' && r.wall.levels[r.wall.levels.length - 1].z < t.h - 1e-9) out.push({ kind: 'note', text: t.wall === 'soldier' ? L('Fuss frei: Die Träger kragen unter der untersten Lage bis zur Sohle aus. Eine Einbindung unter die Sohle ist nicht gerechnet.', 'Free toe: the soldier piles cantilever below the lowest level down to the base. Embedment below the base is not calculated.') : L(`Fuss frei: Die ${sheetWord(t).de} kragen unter der untersten Lage bis zur Sohle aus. Eine Einbindung unter die Sohle ist nicht gerechnet.`, `Free toe: the ${sheetWord(t).en} cantilever below the lowest level down to the base. Embedment below the base is not calculated.`) });
  if (t.foot !== 'free') out.push({ kind: 'note', text: L(`Fuss ${t.foot === 'fixed' ? 'eingespannt' : 'gestützt'}: Die Kraft am Fuss (R_F${t.foot === 'fixed' ? ', M_F' : ''}) muss der Boden unter der Sohle aufnehmen – Einbindetiefe nicht nachgewiesen.`, `Toe ${t.foot === 'fixed' ? 'fixed' : 'pinned'}: the force at the toe (R_F${t.foot === 'fixed' ? ', M_F' : ''}) must be carried by the soil below the base – embedment depth not checked.`) });
  if (t.wall === 'soldier') out.push({ kind: 'note', text: L('Rühlwand: Die Ausfachung zwischen den Trägern (Holzbohlen, Kanaldielen, Spritzbeton) ist nicht nachgewiesen.', 'Soldier pile wall: the lagging between the piles (timber planks, trench sheets, shotcrete) is not checked.') });
  if (r.pit) {
    out.push({ kind: 'note', text: L('Einseitige Baugrube: Erddruck als Rechteck nach Lehmann wie beim Graben. Für Baugrubenwände kennt die EAB eigene Lastfiguren; die sind nicht frei zugänglich und darum nicht verwendet.', 'One-sided pit: earth pressure as a rectangle after Lehmann as for a trench. For excavation walls the EAB has its own load figures; they are not freely available and therefore not used.') });
    out.push({ kind: 'note', text: L(`Nicht nachgewiesen: Querkraft, Durchbiegung, Kippen der Longarine, Anschlüsse von Longarine und Steife, Eigengewicht der Steifen, die senkrechte Kraft V = R · tan α an der Wand (hebt Longarine und Wand an: Konsole, Reibung), Beton und Bewehrung des Fundaments, ${r.abut.Ep > 0 ? 'Verschiebung des Fundaments bis zum vollen Erdwiderstand' : 'Erdwiderstand vor dem Fundament (Reserve)'}, Grundbruch unter dem Fundament (σ_R,d aus dem Gutachten), Böschung oder Gegenwand der Baugrube, Einbindung der Wand unter die Sohle, Bauzustände (Aushub mit Berme, Steifen nacheinander einbauen): gerechnet ist der Endzustand. Grundwasser ist nicht berücksichtigt.`, `Not checked: shear, deflection, lateral-torsional buckling of the waler, connections of waler and raker, self-weight of the rakers, the vertical force V = R · tan α at the wall (lifts waler and wall: bracket, friction), concrete and reinforcement of the footing, ${r.abut.Ep > 0 ? 'displacement of the footing until the full passive resistance develops' : 'passive resistance in front of the footing (reserve)'}, bearing failure below the footing (σ_R,d from the report), slope or opposite side of the pit, embedment of the wall below the base, construction stages (excavation with a berm, installing the rakers one after the other): the final state is calculated. Groundwater is not considered.`) });
    return out;
  }
  if (r.strut.kind === 'prop') out.push({ kind: 'warn', path: 'trench.strut.profile', text: L(`${r.strut.name}: Deckenstützen sind vom Hersteller nur lotrecht zugelassen, als Spriess nicht. Kanalstrebe, Rohr oder Walzprofil wählen.`, `${r.strut.name}: slab props are approved by the manufacturer for vertical use only, not as a strut. Choose a trench strut, tube or rolled section.`) });
  if (r.strut.kind === 'channel') out.push({ kind: 'note', text: L('Kanalstrebe nach der Anleitung des Herstellers einbauen: Spindeln abwechselnd rechts und links, Auflageplatten satt am Verbau (Abweichungen mit Hartholzkeilen ausgleichen), nur Druck – keine angehängten oder aufgelegten Lasten.', 'Install the trench strut to the manufacturer’s instructions: spindles alternately right and left, bearing plates flush against the lining (compensate deviations with hardwood wedges), compression only – no suspended or superimposed loads.') });
  const vText = t.strut.alpha > 0 ? L(`, senkrechte Komponente der geneigten Spriesse V = R · tan α = ${f(r.strut.V)} kN (Anschluss, Konsole der Longarine)`, `, vertical component of the inclined struts V = R · tan α = ${f(r.strut.V)} kN (connection, waler bracket)`) : '';
  out.push({ kind: 'note', text: L(`Nicht nachgewiesen: Querkraft, Durchbiegung, Kippen der Longarine (über den Spriessen ist ihr freier Flansch gedrückt), Anschlüsse von Longarine und Spriess, Eigengewicht des Spriesses${vText}. Grundwasser ist nicht berücksichtigt.`, `Not checked: shear, deflection, lateral-torsional buckling of the waler (over the struts its free flange is in compression), connections of waler and strut, self-weight of the strut${vText}. Groundwater is not considered.`) });
  return out;
}

function boxMessages(t, r) {
  const b = r.box;
  const out = [];
  const bad = b.plates.filter((p) => p.loaded && p.eta > 1 + 1e-9);
  // K1: Lastbeiwert unter 1.5 wirkt bei den zulässigen Herstellerwerten nicht (orange am Feld, kein Fehler)
  if (b.gammaFloor) out.push({ kind: 'warn', path: 'trench.gammaF', soft: true, text: L(`γ_F = ${f(t.gammaF)} wirkt hier nicht unter ${f(b.gammaF, 1)}: Der zulässige Erddruck des Herstellers ist R_k / ${f(b.gammaF, 1)}. Gerechnet ist mit γ_F = ${f(b.gammaF, 1)}.`, `γ_F = ${f(t.gammaF)} has no effect below ${f(b.gammaF, 1)} here: the manufacturer’s permissible earth pressure is R_k / ${f(b.gammaF, 1)}. Calculated with γ_F = ${f(b.gammaF, 1)}.`) });
  if (bad.length) out.push({ kind: 'warn', path: 'trench.box.L', text: L(`${bad.map((p) => plateName(p)).join(' und ')}: e_d = ${f(b.ed)} kN/m² > R_k = ${f(bad[0].Rk, 1)} kN/m². Kürzere Platten (grösseres R_k) oder ein stärkeres System wählen.`, `${bad.map((p, i) => (i ? plateName(p).toLowerCase() : plateName(p))).join(' and ')}: e_d = ${f(b.ed)} kN/m² > R_k = ${f(bad[0].Rk, 1)} kN/m². Choose shorter plates (larger R_k) or a stronger system.`) });
  if (r.warnings.some((x) => x.kind === 'topUnused')) out.push({ kind: 'note', text: L(`Die Grundplatte reicht allein bis über das Gelände (${f(b.base.H)} m ≥ h = ${f(t.h)} m): Die Aufsatzplatte ist nicht nötig.`, `The base plate alone reaches above ground (${f(b.base.H)} m ≥ h = ${f(t.h)} m): the top plate is not needed.`) });
  if (b.strut.Fzul === null) out.push({ kind: 'note', text: L(`${strutName(b.strut)}: Die Unterlage nennt keine zulässige Kraft.`, `${strutName(b.strut)}: the documentation gives no permissible force.`) });
  if (r.heave && !r.heave.ok) out.push({ kind: 'warn', text: L(`Grundbruch: F = ${fBelow(r.heave.F, r.heave.Freq)} < ${f(r.heave.Freq)}. Sohle belasten oder Boden verbessern; eine Verbaubox bindet nicht unter die Sohle ein.`, `Base heave: F = ${fBelow(r.heave.F, r.heave.Freq)} < ${f(r.heave.Freq)}. Load the base or improve the soil; a trench box is not embedded below the base.`) });
  if (r.heave && t.kMode === 'phi' && t.phi >= 25) out.push({ kind: 'note', text: L(`φ = ${f(t.phi, 1)}° ≥ 25°: Der Grundbruchnachweis nach Skempton ist nur bei weichen bindigen Böden nötig.`, `φ = ${f(t.phi, 1)}° ≥ 25°: the base heave check after Skempton is only needed for soft cohesive soils.`) });
  if (!r.heave && t.kMode === 'phi' && t.phi < 25) out.push({ kind: 'note', text: L(`φ = ${f(t.phi, 1)}° < 25°: weicher bindiger Boden – Grundbruch nach Skempton nachweisen.`, `φ = ${f(t.phi, 1)}° < 25°: soft cohesive soil – check base heave after Skempton.`) });
  out.push({ kind: 'note', text: L('Verbaubox: Geprüft sind die Platten gegen den Erddruck nach der Herstellertabelle und ob eine Strebe zur Breite passt. Nicht nachgewiesen: Strebenkräfte, Verformung, Ein- und Ausbau (Einstell- oder Absenkverfahren), Grundwasser. Für den Einsatz gilt die Aufbau- und Verwendungsanleitung des Herstellers.', 'Trench box: the plates are checked against the earth pressure from the manufacturer table, and whether a strut fits the width. Not checked: strut forces, deformation, installation and removal (placing or lowering method), groundwater. The manufacturer’s assembly and operating instructions apply on site.') });
  return out;
}

// ---------- Quellen ----------

export function trenchSourceItems() {
  return [
    L('Grabenverbau – Erddruck nach Lehmann e_ah = (0.65 · γ · h + 1.3 · p) · K_ah als Rechteck über die Grabentiefe, Rechenweg Dielen → Longarine → Spriess, Grundbruch F = N_c · c / (γ · t + p − q) mit F = 1.2 bis 1.3 (Unterrichtsunterlage, vom Autor der App am 11.12.2026 freigegeben). Grundlage: H. Lehmann, <em>Die Verteilung des Erdangriffs an einer oben drehbar gelagerten Wand</em>, Die Bautechnik 20 (1942), Heft 31/32, S. 272–282.',
      'Trench shoring – earth pressure after Lehmann e_ah = (0.65 · γ · h + 1.3 · p) · K_ah as a rectangle over the trench depth, design sequence sheets → waler → strut, base heave F = N_c · c / (γ · t + p − q) with F = 1.2 to 1.3 (course material, released by the app’s author on 11.12.2026). Background: H. Lehmann, <em>Die Verteilung des Erdangriffs an einer oben drehbar gelagerten Wand</em>, Die Bautechnik 20 (1942), issue 31/32, pp. 272–282.'),
    L('Umlagerung des Erddrucks bei mehrfach gestütztem Grabenverbau in ein flächengleiches Rechteck: DIN 4124:1981-08 <em>Baugruben und Gräben</em>, Abschnitt 9.3.3 (zurückgezogen), frei lesbar: <a href="https://umwelt-online.de/recht/bau/din/4124b.htm" rel="noopener">umwelt-online.de</a>',
      'Redistribution of the earth pressure on multiply supported trench linings into a rectangle of equal area: DIN 4124:1981-08 <em>Baugruben und Gräben</em>, section 9.3.3 (withdrawn), freely readable: <a href="https://umwelt-online.de/recht/bau/din/4124b.htm" rel="noopener">umwelt-online.de</a>'),
    L('Tragfähigkeitsbeiwert N_c nach Skempton (1951) für tonige Böden: N_c = 5 · (1 + 0.2 · D_f/B) für D_f/B &lt; 2.5, sonst 7.5 (langer Streifen, B/L → 0): NPTEL, Kurs 105101083, Modul 2 <em>Theory of Earth Pressure and Bearing Capacity</em>, Lecture 8, Abschnitt 8.1, Seite 10 von 11, abgerufen 22.12.2026: <a href="https://archive.nptel.ac.in/content/storage2/courses/105101083/Slides/Module%202/Lecture9/8.1_10.html" rel="noopener">archive.nptel.ac.in</a>. Grundbruch der Grabensohle (Terzaghi, Bjerrum &amp; Eide): Caltrans <em>Trenching and Shoring Manual</em>, Kap. 10-3, Juli 2025: <a href="https://dot.ca.gov/-/media/dot-media/programs/engineering/documents/structureconstruction/ts/ts-chpt-10-a11y.pdf" rel="noopener">dot.ca.gov</a>',
      'Bearing capacity factor N_c after Skempton (1951) for clays: N_c = 5 · (1 + 0.2 · D_f/B) for D_f/B &lt; 2.5, otherwise 7.5 (long strip, B/L → 0): NPTEL, course 105101083, module 2 <em>Theory of Earth Pressure and Bearing Capacity</em>, lecture 8, section 8.1, page 10 of 11, retrieved 22.12.2026: <a href="https://archive.nptel.ac.in/content/storage2/courses/105101083/Slides/Module%202/Lecture9/8.1_10.html" rel="noopener">archive.nptel.ac.in</a>. Base heave of trenches (Terzaghi, Bjerrum &amp; Eide): Caltrans <em>Trenching and Shoring Manual</em>, ch. 10-3, July 2025: <a href="https://dot.ca.gov/-/media/dot-media/programs/engineering/documents/structureconstruction/ts/ts-chpt-10-a11y.pdf" rel="noopener">dot.ca.gov</a>'),
    L('Kanaldielen, Leichtprofile und Spundbohlen (W, I, Gewicht, Baubreite): Herstellerkataloge <em>Hirnböck Stabau 2022</em> (Kanaldielen S. 18, Leichtprofile S. 20–21, Stahlrohre S. 35; nicht mehr frei abrufbar) und <em>Hoesch Spundwand 2023</em>, übernommen aus der Profilliste von BeamSmith Web. Am 22.12.2026 stichprobenweise gegen die aktuelle Ausgabe geprüft (Hirnböck Stabau, Produktkatalog, 6.0 Auflage, Jänner 2025, Kanaldielen S. 22, Leichtprofile S. 24–25, Stahlrohre S. 39): gleich; das Widerstandsmoment der Kanaldielen ist dort berichtigt und stimmt mit der App: <a href="https://www.spundbohle.at/wp-content/uploads/2025/02/Folder_A5_HOCH_2025-DE-WEB.pdf" rel="noopener">spundbohle.at</a>. Kanaldielen und Leichtprofile: Werte je Profil, mit der Baubreite b auf 1 m Wand umgerechnet. Streckgrenze der Spundwandstähle S240GP … S430GP = Zahl im Namen (EN 10248-1:1995).',
      'Trench sheets, lightweight sections and sheet piles (W, I, weight, width): manufacturer catalogues <em>Hirnböck Stabau 2022</em> (trench sheets p. 18, lightweight sections pp. 20–21, steel tubes p. 35; no longer freely available) and <em>Hoesch Spundwand 2023</em>, taken from the section list of BeamSmith Web. Spot-checked on 22.12.2026 against the current edition (Hirnböck Stabau, product catalogue, 6th edition, January 2025, trench sheets p. 22, lightweight sections pp. 24–25, steel tubes p. 39): identical; the section modulus of the trench sheets is corrected there and matches the app: <a href="https://www.spundbohle.at/wp-content/uploads/2025/02/Folder_A5_HOCH_2025-DE-WEB.pdf" rel="noopener">spundbohle.at</a>. Trench sheets and lightweight sections: values per section, converted to 1 m of wall with the width b. Yield strength of sheet pile steels S240GP … S430GP = number in the name (EN 10248-1:1995).'),
    L('Knickwiderstand der Spriesse N_K,Rd = χ_K · A · f_y / γ_M mit den Knickspannungskurven nach SIA 263:2013 (EN 1993-1-1:2005, 6.3.1), γ_M = 1.05: gemeinsames Modul von StatiCulator und BeamSmith (steel-buckling.js). Rundrohre ROR nach Hirnböck Stabau 2022 (D nach EN 10220:2002), Querschnittswerte aus der Geometrie gerechnet.',
      'Buckling resistance of the struts N_K,Rd = χ_K · A · f_y / γ_M with the buckling curves to SIA 263:2013 (EN 1993-1-1:2005, 6.3.1), γ_M = 1.05: shared module of StatiCulator and BeamSmith (steel-buckling.js). Circular tubes ROR after Hirnböck Stabau 2022 (D to EN 10220:2002), section properties computed from the geometry.'),
    L('Einseitige Baugrube mit Schrägsteifen: Gleiten des Fundaments nach EN 1997-1:2004, 6.5.3, R_d = V_d · tan δ_d; Sohlreibung bei Ortbeton nach EN 1997-1, 6.5.3(10) δ_d = φ′_cv,d (Winkel im kritischen Zustand), nach DIN 1054 δ = φ′ (Vorgabe der App, δ lässt sich eingeben): Autodesk, <em>Robot Structural Analysis Professional 2015, Hilfe – Foundation Design – Sliding</em> (CC BY-NC-SA 3.0), abgerufen 22.12.2026: <a href="https://help.autodesk.com/cloudhelp/2015/ENU/Robot/files/GUID-8B3FDEFA-81E1-4615-A96F-DE1749472898.htm" rel="noopener">help.autodesk.com</a>. Erdwiderstand seitlich des Fundaments zu null gesetzt, weil nicht sicher vorhanden: SCIA Engineer 21, Hilfe, <em>Sliding check</em>, abgerufen 22.12.2026: <a href="https://help.scia.net/21.0/en/foundations/foundation_pad_incl_checks/ec7_sliding_check.htm" rel="noopener">help.scia.net</a>. Teilbeiwerte γ_R,h und γ_R,e: Eingabe, Vorgaben 1.1 und 1.4 wie Satz R2 in EN 1997-1, Anhang A – den nationalen Anhang prüfen. Erdwiderstand vor dem eingebundenen Teil wahlweise mit K_p = tan²(45° + φ/2) nach Rankine (NPTEL, Modul 2, Lecture 7, Abschnitt 7.1, Seite 5, abgerufen 22.12.2026: <a href="https://archive.nptel.ac.in/content/storage2/courses/105101083/Slides/Module%202/Lecture8/5.html" rel="noopener">archive.nptel.ac.in</a>). Sohldruck mit Ausmitte (Trapez, klaffende Fuge): Gleichgewicht am starren Block; σ_R,d aus dem Baugrundgutachten.',
      'One-sided pit with rakers: sliding of the footing to EN 1997-1:2004, 6.5.3, R_d = V_d · tan δ_d; base friction for cast in situ concrete to EN 1997-1, 6.5.3(10) δ_d = φ′_cv,d (critical state angle), to DIN 1054 δ = φ′ (the app’s default, δ can be entered): Autodesk, <em>Robot Structural Analysis Professional 2015, Help – Foundation Design – Sliding</em> (CC BY-NC-SA 3.0), retrieved 22.12.2026: <a href="https://help.autodesk.com/cloudhelp/2015/ENU/Robot/files/GUID-8B3FDEFA-81E1-4615-A96F-DE1749472898.htm" rel="noopener">help.autodesk.com</a>. Passive resistance beside the footing set to zero because it is not reliably present: SCIA Engineer 21, Help, <em>Sliding check</em>, retrieved 22.12.2026: <a href="https://help.scia.net/21.0/en/foundations/foundation_pad_incl_checks/ec7_sliding_check.htm" rel="noopener">help.scia.net</a>. Partial factors γ_R,h and γ_R,e: input, defaults 1.1 and 1.4 as set R2 in EN 1997-1, Annex A – check the national annex. Optional passive resistance in front of the embedded part with K_p = tan²(45° + φ/2) after Rankine (NPTEL, module 2, lecture 7, section 7.1, page 5, retrieved 22.12.2026: <a href="https://archive.nptel.ac.in/content/storage2/courses/105101083/Slides/Module%202/Lecture8/5.html" rel="noopener">archive.nptel.ac.in</a>). Base pressure with eccentricity (trapezoid, opening joint): equilibrium of the rigid block; σ_R,d from the geotechnical report.'),
    L('Einseitige Baugrube, Ausmitte des Fundaments: unter charakteristischen ständigen Lasten keine klaffende Fuge (1. Kernweite, einachsig e ≤ l_F/6), unter ständigen und veränderlichen die Sohle bis zum Schwerpunkt überdrückt (2. Kernweite, einachsig e ≤ l_F/3) nach DIN EN 1997-1, A 6.6.5: Dlubal, <em>Online-Handbuch RFEM 6 Betonfundamente – Fundamentverdrehung</em> (Stand 15.10.2026, abgerufen 22.12.2026): <a href="https://www.dlubal.com/de/downloads-und-infos/dokumente/online-handbuecher/rfem-6-concrete-foundations/005741" rel="noopener">dlubal.com</a>. Bei e > l_F/3 besondere Vorkehrungen nach EN 1997-1, 6.5.4: Dlubal, <em>Stark exzentrische Belastungen</em> (Stand 22.07.2026, abgerufen 22.12.2026): <a href="https://www.dlubal.com/de/downloads-und-infos/dokumente/online-handbuecher/rfem-6-concrete-foundations/005740" rel="noopener">dlubal.com</a>. Ständig ist der Erddruck aus dem Boden, die Auflast ist veränderlich (Annahme der App).',
      'One-sided pit, eccentricity of the footing: under characteristic permanent loads no gaping joint (first core, uniaxial e ≤ l_F/6), under permanent and variable loads the base compressed up to its centroid (second core, uniaxial e ≤ l_F/3) to DIN EN 1997-1, A 6.6.5: Dlubal, <em>RFEM 6 Concrete Foundations online manual – Fundamentverdrehung</em> (foundation rotation, edition 15.10.2026, retrieved 22.12.2026): <a href="https://www.dlubal.com/de/downloads-und-infos/dokumente/online-handbuecher/rfem-6-concrete-foundations/005741" rel="noopener">dlubal.com</a>. For e > l_F/3 special precautions to EN 1997-1, 6.5.4: Dlubal, <em>Stark exzentrische Belastungen</em> (highly eccentric loads, edition 22.07.2026, retrieved 22.12.2026): <a href="https://www.dlubal.com/de/downloads-und-infos/dokumente/online-handbuecher/rfem-6-concrete-foundations/005740" rel="noopener">dlubal.com</a>. The earth pressure from the soil is permanent, the surcharge variable (assumption of the app).'),
    L(`Kanalstreben: ${strutDocLink('schake')}, Tabelle „Technische Daten“, S. 2 (Längenbereich, Gebrauchslast am kurzen und am langen Ende, Gewicht). Nachweis mit der Gebrauchslast: ${strutDocLink('din4124')}. Deckenstützen nur lotrecht zugelassen: ${['dokaZ', 'dokaAI', 'peri', 'huennebeckZ'].map(strutDocLink).join('; ')}`,
      `Trench struts: ${strutDocLink('schake')}, table “Technische Daten”, p. 2 (length range, working load at the short and the long end, weight). Check with the working load: ${strutDocLink('din4124')}. Slab props approved for vertical use only: ${['dokaZ', 'dokaAI', 'peri', 'huennebeckZ'].map(strutDocLink).join('; ')}`),
    L(`Holzspriesse: Kennwerte Nadelholz C24 (Tab. B6-2, nach EN 338), γ_M (Tab. C1-3), k_mod (Tab. C1-4) und Knicken mit k_c (Abschnitt D2, β_c = 0.2) nach ${strutDocLink('kit')}; die Formeln für λ_rel, k und k_c auch in ${strutDocLink('staad')}. Kontrolle mit dem Normverbau: ${strutDocLink('din4124a')}, Zeilen 7 und 8 (Rundholzsteifen Ø10 cm).`,
      `Timber struts: values for softwood C24 (Tab. B6-2, to EN 338), γ_M (Tab. C1-3), k_mod (Tab. C1-4) and buckling with k_c (section D2, β_c = 0.2) from ${strutDocLink('kit')}; the formulas for λ_rel, k and k_c also in ${strutDocLink('staad')}. Check against the standard shoring: ${strutDocLink('din4124a')}, rows 7 and 8 (round timber struts Ø10 cm).`),
    L(`Verbauboxen und Alu-Leichtverbau (Plattenmasse, R_k je Platte, Streben mit zulässiger Kraft, Einbautiefe), über die Schweizer Händler Robert Aebi AG und Bau Power Group AG: ${boxDocList()}`,
      `Trench boxes and aluminium light shoring (plate sizes, R_k per plate, struts with permissible force, installation depth), via the Swiss dealers Robert Aebi AG and Bau Power Group AG: ${boxDocList()}`),
  ];
}

const strutDocLink = (key) => { const d = STRUT_DOCS[key]; return `${docLabel(d, true)}: <a href="${d.url}" rel="noopener">${new URL(d.url).hostname}</a>`; };
const boxDocList = () => Object.values(BOX_DOCS).map((d) => `${docLabel(d, true)}: <a href="${d.url}" rel="noopener">${new URL(d.url).hostname}</a>`).join('; ');
