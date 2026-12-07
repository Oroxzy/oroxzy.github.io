// Lösungsweg Böschung (Standsicherheit), Schema docs/web/schema-boeschung.md, Abschnitt „Lösungsweg“. Drei Verfahren
// in einer Rechnung, massgebend ist der Gleitkreis nach Bishop:
//   slopeGeo     Böschung und Auflast (H, β, n, L, q mit a und b, F_erf) · Boden und Wasser (Schichten, GWS/Hangwasser)
//   slopeInf     unendlich lange Böschung (Überschlag): F trocken, mit Strömung parallel zum Hang, Fall m
//   slopeWedge   Starrkörper mit ebener Gleitfuge durch den Fuss: Lasten und Kräfte · Widerstand und Sicherheit
//   slopeCircle  Gleitkreis nach Bishop: massgebender Kreis · Lamellen (Formel, Tabelle, Beispiel) · Iteration und F
//   slopeProof   Nachweis F_min ≥ F_erf
// Bausteine aus shared/steps.js, Hilfen aus solution-sheet.js, Abschnittstitel aus solution-parts.js. Läuft ohne DOM
// (Node-Tests: tests-solution-slope.js).
//
// slopeSolution(model, sl, { mode, decimals, start, lang, sketch }) → { html, steps }
//   sl     Ergebnis von computeSlope (slope.js); alle Zahlen kommen von dort, hier wird nur gezeigt und mit den
//          gezeigten Zahlen nachgerechnet (relation() setzt „=“ oder „≈“)
//   mode   'overview' | 'exam' | 'explain' – Prüfung blendet note() und .sol-details per CSS aus, Erklärt hängt
//          why()-Boxen an; die Lamellentabelle steht in der Übersicht zugeklappt (<details>), sonst offen
//   start  erste Schrittnummer; steps = Anzahl der verwendeten Nummern
//   lang   Sprache des Aufrufs: Die Texte entstehen mit L() in der geltenden Sprache (wie solution-sheet.js und
//          solution-wall.js); app.js übergibt lang() und setzt die Sprache selbst
//   sketch Stil der Skizzen (wird angenommen; Skizzen im Lösungsweg hat die Böschung noch keine)
//
// Zahlen: Eingaben ohne Informationsverlust (γ, φ, c, β, q wie eingegeben; H, a, b mit length), Längen und
// Koordinaten mit max(2, decimals) Stellen, Kräfte und Summen mit decimals (bei 0/1 Stellen drei gültige Ziffern),
// Sicherheiten mit max(2, decimals), im Nachweis so viele, dass Zahl und Urteil zusammenpassen (verdict.js).
// Winkel aus der Suche (θ) mit 2, Lamellenwinkel α mit 1 Stelle, m_α mit max(3, decimals).
// Koordinaten wie im Rechenkern: x ab der Böschungskante nach rechts, y ab dem Fuss nach oben; Fuss (−L | 0).
import { L } from './i18n.js';
import { message } from './messages.js';
import { verdictTexts } from './verdict.js';
import { fixed, escapeHtml, length } from '../shared/format.js';
import { eq, res, tex, note, given, why, underlined, unit, relation, checkMark } from '../shared/steps.js';
import { tx, hold, plainNum, solutionContext, addStep, finish, stepText } from './solution-sheet.js';

// Abschnitte des Lösungswegs (Schlüssel in solution-parts.js)
export const SLOPE_PARTS = ['slopeGeo', 'slopeInf', 'slopeWedge', 'slopeCircle', 'slopeProof'];

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const EPS = 1e-9;
const RAD = Math.PI / 180;
const tanD = (value) => Math.tan(Number(value) * RAD);
const sinD = (value) => Math.sin(Number(value) * RAD);
const cosD = (value) => Math.cos(Number(value) * RAD);
// Zahl in HTML (Tabellen, Fliesstext): Minus als „−“
const htmlNum = (text) => String(text).replace(/^-/, '−');
const sub = (html) => `<p class="sol-sub">${html}</p>`;
// Zeile mit Urteil (Leiste und Ergebnisspalte, js/solution-ui.js)
const verdictRow = (html, ok) => `<div data-verdict="${ok ? 'ok' : 'bad'}">${html}</div>`;
// Ergebnis als Marke in der Textschrift (wie solution-sheet.js „Fall 3“), Bedeutung grau daneben
const tagLine = (tag, what = '') => `<div class="sol-res gb-res-text"><b class="gb-case-tag">${escapeHtml(tag)}</b>${what ? ` <span class="gb-case-what">${escapeHtml(what)}</span>` : ''}</div>`;
// Werte, die man abliest (Kreis, Mittelpunkt), als Ergebnis in Textfarbe
const givenRes = (source) => `<div class="sol-res gb-res-given">${tex(source)}</div>`;
const msgList = (items, decimals) => items.map((item) => escapeHtml(message(item, { decimals }))).join('<br>');

// ---------- Tabellen ----------
const th = (html, num = true) => `<th${num ? ' class="num"' : ''}>${html}</th>`;
const td = (html, num = true) => `<td${num ? ' class="num"' : ''}>${html}</td>`;
const tableHtml = (cls, head, rows, foot = '') => `<div class="gb-table-wrap"><table class="sol-table ${cls}"><thead><tr>${head.join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
// Einheitenzeile unter einer Tabelle (HTML aus tx(): maskiert, Indizes tiefgestellt)
const unitsLine = (html) => `<p class="gb-muted gb-table-units">${html}</p>`;

// ---------- Zahlen und Zeichen in der aktuellen Sprache ----------

function formats(ctx) {
  const d = ctx.d;
  const m = ctx.mid;
  return {
    len: (v) => fixed(v, m), // Längen, Breiten, Koordinaten [m]
    force: (v) => (d >= 2 ? fixed(v, d) : stepText(v, d)), // Kräfte, Summen [kN/m], Drücke [kN/m²]
    safe: (v) => fixed(v, m), // Sicherheiten
    ratio: (v) => fixed(v, m), // n, m
    theta: (v) => fixed(v, 2),
    alpha: (v) => fixed(v, 1),
    mAlpha: (v) => fixed(v, Math.max(3, d)),
    iter: (v) => fixed(v, Math.max(4, d)),
    input: (v) => length(v, d), // H, a, b, Tiefen
  };
}

function symbols() {
  return {
    erf: L('erf', 'req'),
    tr: L('tr', 'dry'),
    wedge: L('Keil', 'wedge'),
    circle: L('Kreis', 'circle'),
    Z: L('Z', 'S'), // Zähler der Lamelle (Widerstand ohne m_α)
    A: L('A', 'D'), // Antrieb der Lamelle
    bK: L('b_{\\text{K}}', 'b_{\\text{top}}'), // Breite des Keils auf der Krone
    bKt: L('b_K', 'b_top'),
    bP: 'b_{\\text{P}}', // Breite der Auflast über dem Keil
    zw: L('z_{\\text{GWS}}', 'z_{\\text{GWL}}'),
    zwt: L('z_GWS', 'z_GWL'),
  };
}

// Ergebniszeile „lhs = Formel = Zahlen (=|≈) Wert“; ohne final als Zwischenwert (nicht unterstrichen)
function line(lhs, formula, numbers, shown, u, calc, final = true) {
  const value = `${shown}${u ? unit(u) : ''}`;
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

const hintStep = (ctx, title, html) => addStep(ctx, title, given(html));

// ---------- Böschung und Boden ----------

function slopeStep(ctx, sl, model) {
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const H = f.input(g.H);
  const beta = plainNum(g.beta);
  let body = note(tx(
    'Die Böschung steigt vom Fuss links zur Krone rechts an. Ihre Neigung β zählt gegen die Waagrechte; oft schreibt man sie als Verhältnis Höhe : Länge = 1 : n.',
    'The slope rises from the toe on the left to the crest on the right. Its inclination β is measured from the horizontal; it is often written as the ratio height : length = 1 : n.',
  ));
  body += given(tx(`Böschungshöhe H = ${H} m (Krone über Fuss), Neigung β = ${beta}°.`, `Slope height H = ${H} m (crest above toe), inclination β = ${beta}°.`));
  body += eq(`\\tan\\beta = \\dfrac{1}{n}`);
  const n = f.ratio(g.n);
  body += res(line('n', '\\dfrac{1}{\\tan\\beta}', `\\dfrac{1}{\\tan ${beta}^\\circ}`, n, '', 1 / tanD(beta)));
  body += res(line('L', 'H \\cdot n', `${H} \\cdot ${n}`, f.len(g.L), 'm', Number(H) * Number(n)));
  body += given(tx(
    `Koordinaten der folgenden Schritte: x waagrecht ab der Böschungskante (nach rechts positiv), y lotrecht ab dem Fuss. Der Fuss liegt bei (−L | 0) = (${htmlNum(f.len(-g.L))} | 0), die Kante bei (0 | H) = (0 | ${H}).`,
    `Coordinates in the following steps: x horizontal from the top edge of the slope (positive to the right), y vertical from the toe. The toe lies at (−L | 0) = (${htmlNum(f.len(-g.L))} | 0), the top edge at (0 | H) = (0 | ${H}).`,
  ));
  const load = g.load;
  if (load && finite(load.q) && load.q > 0) {
    const q = plainNum(load.q);
    const s = model && model.slope && typeof model.slope === 'object' ? model.slope : {};
    const a = f.input(finite(s.qDist) ? s.qDist : load.x1);
    // Breite: Eingabe; ohne Modell aus der Geometrie (x2 vor dem Bildrand = begrenzt)
    const width = finite(s.qWidth) ? s.qWidth : (!model && finite(load.x2) && finite(g.xMax) && load.x2 < g.xMax - 1e-9 ? load.x2 - load.x1 : null);
    const wide = width === null;
    body += given(wide
      ? tx(`Auflast q = ${q} kN/m² auf der Krone ab a = ${a} m hinter der Böschungskante, nach rechts unbegrenzt (x ≥ ${a} m).`,
        `Surcharge q = ${q} kN/m² on the crest from a = ${a} m behind the top edge, unlimited to the right (x ≥ ${a} m).`)
      : tx(`Auflast q = ${q} kN/m² auf der Krone im Abstand a = ${a} m von der Böschungskante, Breite b = ${f.input(width)} m (x = ${f.input(load.x1)} … ${f.input(load.x2)} m).`,
        `Surcharge q = ${q} kN/m² on the crest at a distance a = ${a} m from the top edge, width b = ${f.input(width)} m (x = ${f.input(load.x1)} … ${f.input(load.x2)} m).`));
  } else {
    body += given(tx('Keine Auflast auf der Krone.', 'No surcharge on the crest.'));
  }
  if (finite(sl.Freq)) {
    body += given(tx(`Erforderliche Sicherheit F_${S.erf} = ${plainNum(sl.Freq)} (Eingabe).`, `Required factor of safety F_${S.erf} = ${plainNum(sl.Freq)} (input).`));
  }
  if (ctx.explain) {
    body += why(tx('Was heisst 1 : n?', 'What does 1 : n mean?'), [
      tx(`Auf 1 m Höhe gehört n m waagrechte Länge. Hier: 1 : ${n}, also L = ${f.len(g.L)} m für H = ${H} m. Je grösser n, desto flacher die Böschung.`,
        `Each metre of height goes with n metres of horizontal length. Here: 1 : ${n}, so L = ${f.len(g.L)} m for H = ${H} m. The larger n, the flatter the slope.`),
    ]);
  }
  addStep(ctx, L('Böschung und Auflast', 'Slope and surcharge'), body);
}

function soilStep(ctx, sl) {
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  const layers = Array.isArray(g.layers) ? g.layers : [];
  let body = note(tx(
    'Die Schichten liegen waagrecht und zählen ab der Krone nach unten. Die unterste reicht unbegrenzt weiter, auch vor und unter dem Fuss.',
    'The layers are horizontal and count downward from the crest. The lowest one continues without limit, also in front of and below the toe.',
  ));
  const rows = layers.map((layer) => {
    const zTop = g.H - layer.yTop;
    const zBottom = finite(layer.yBottom) ? g.H - layer.yBottom : null;
    const depth = `${htmlNum(f.input(Math.abs(zTop) < 1e-9 ? 0 : zTop))} – ${zBottom === null ? '∞' : htmlNum(f.input(zBottom))}`;
    return `<tr>${td(layer.nr, false)}${td(depth)}${td(plainNum(layer.gamma))}${td(plainNum(layer.phi))}${td(plainNum(layer.c))}</tr>`;
  });
  body += tableHtml('gb-sol-slope-layers', [th(escapeHtml(L('Schicht', 'Layer')), false), th(escapeHtml(L('Tiefe unter der Krone', 'Depth below crest'))), th('γ'), th('φ'), th('c')], rows);
  body += unitsLine(tx('Tiefe in m, γ in kN/m³ (Gesamtwichte), φ in °, c in kN/m²', 'Depth in m, γ in kN/m³ (total unit weight), φ in °, c in kN/m²'));
  const w = g.water;
  let what = L('kein Grundwasser', 'no groundwater');
  if (w && w.kind === 'level' && finite(w.depth)) {
    const z = f.input(w.depth);
    const yw = g.H - w.depth;
    body += given(tx(`Waagrechter Grundwasserspiegel ${S.zwt} = ${z} m unter der Krone.`, `Horizontal groundwater level ${S.zwt} = ${z} m below the crest.`));
    body += eq(line('y_w', `H - ${S.zw}`, `${f.input(g.H)} - ${z}`, f.len(yw), 'm', Number(f.input(g.H)) - Number(z), false));
    if (yw > EPS) {
      body += given(tx(
        'Der Spiegel liegt über dem Fuss: Das Wasser tritt an der Böschung aus. Freies Wasser vor dem Fuss und Strömungskräfte sind nicht berücksichtigt.',
        'The water level lies above the toe: the water emerges on the slope face. Free water in front of the toe and seepage forces are not taken into account.',
      ));
    } else {
      body += note(tx('Der Spiegel liegt auf oder unter dem Fuss.', 'The water level lies at or below the toe.'));
    }
    what = L(`GWS ${z} m unter der Krone`, `GWL ${z} m below the crest`);
  } else if (w && w.kind === 'parallel' && finite(w.depth)) {
    const dd = f.input(w.depth);
    body += given(tx(
      `Hangwasser parallel zum Gelände mit Flurabstand d = ${dd} m (überall gleich, auch an der Böschung und vor dem Fuss).`,
      `Slope water parallel to the ground surface at a depth d = ${dd} m below it (the same everywhere, also on the slope face and in front of the toe).`,
    ));
    what = L(`Hangwasser, Flurabstand ${dd} m`, `slope water, ${dd} m below the surface`);
  } else {
    body += given(tx('Kein Grundwasser.', 'No groundwater.'));
  }
  if (w) {
    body += eq(`u = \\gamma_w \\cdot h_w,\\qquad \\gamma_w = ${plainNum(finite(g.gammaW) ? g.gammaW : 10)}${unit('kN/m^3')}`);
    body += note(tx(
      'u ist der Porenwasserdruck an der Gleitfläche, h_w die lotrechte Wasserhöhe darüber. γ ist immer die Gesamtwichte; das Wasser zieht die Rechnung über u ab.',
      'u is the pore water pressure on the slip surface, h_w the vertical height of water above it. γ is always the total unit weight; the calculation subtracts the water through u.',
    ));
  }
  const count = layers.length;
  body += tagLine(L(`${count} ${count === 1 ? 'Schicht' : 'Schichten'}`, `${count} ${count === 1 ? 'layer' : 'layers'}`), what);
  if (ctx.explain && w) {
    body += why(tx('Warum zieht man den Wasserdruck ab?', 'Why is the water pressure subtracted?'), [
      tx('Der Porenwasserdruck drückt die Körner an der Gleitfläche auseinander. Reibung entsteht nur aus dem Teil der Normalkraft, den die Körner tragen: (W − U) · tan φ statt W · tan φ.',
        'The pore water pressure pushes the grains on the slip surface apart. Friction only comes from the part of the normal force carried by the grains: (W − U) · tan φ instead of W · tan φ.'),
    ]);
  }
  addStep(ctx, L('Boden und Wasser', 'Soil and water'), body);
}

// ---------- Unendlich lange Böschung ----------

const CASE_TEXT = {
  dry: () => L('trocken', 'dry'),
  wet: () => L('Strömung parallel zum Hang', 'seepage parallel to the slope'),
  m: () => L('Hangwasser mit Flurabstand', 'slope water below the surface'),
};

// h₁ (Dicke der obersten Schicht) und d für den Fall m – nur, wenn sie zum m der Rechnung passen
function mInputs(g, m) {
  const top = (g.layers || [])[0];
  if (!top || !finite(top.yBottom) || !g.water || !finite(g.water.depth)) return null;
  const h1 = top.yTop - top.yBottom;
  if (!(h1 > EPS)) return null;
  const raw = (h1 - g.water.depth) / h1;
  return Math.abs(Math.min(1, Math.max(0, raw)) - m) < 1e-6 ? { h1, d: g.water.depth, raw } : null;
}

function infiniteStep(ctx, sl) {
  // der Abschnitt heisst schon „Unendlich lange Böschung“
  const title = L('Sicherheit im Überschlag', 'Factor of safety of the estimate');
  const inf = sl.infinite;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  if (!inf || !Array.isArray(inf.rows) || !inf.rows.length || !inf.governing) {
    hintStep(ctx, title, tx('Keine Schicht schneidet die Böschungsfläche – kein Überschlag.', 'No layer intersects the slope face – no estimate.'));
    return;
  }
  const rows = inf.rows;
  const multi = rows.length > 1;
  const beta = plainNum(finite(inf.beta) ? inf.beta : g.beta);
  const gw = plainNum(finite(g.gammaW) ? g.gammaW : 10);
  const water = Boolean(g.water);
  const anyM = rows.some((r) => r.m !== null && r.m !== undefined && finite(r.Fm));
  let body = note(tx(
    'Überschlag: Ein langer, gleichmässiger Hang gleitet auf einer Fläche parallel zur Oberfläche. Dann heben sich die Kräfte auf den Seiten einer Scheibe auf, und F hängt nur von φ und β ab (bei Wasser auch von γ).',
    'Quick estimate: a long, uniform slope slides on a plane parallel to its surface. The forces on the sides of a slice then cancel, and F only depends on φ and β (with water also on γ).',
  ));
  body += eq(`F_{\\text{${S.tr}}} = \\dfrac{\\tan\\varphi}{\\tan\\beta}`);
  if (water) body += eq(`F_w = \\dfrac{\\gamma - \\gamma_w}{\\gamma} \\cdot \\dfrac{\\tan\\varphi}{\\tan\\beta}`);
  if (anyM) body += eq(`F_m = \\left(1 - m \\cdot \\dfrac{\\gamma_w}{\\gamma}\\right) \\cdot \\dfrac{\\tan\\varphi}{\\tan\\beta},\\qquad m = \\dfrac{h_1 - d}{h_1}`);
  if (water) {
    body += note(tx(
      `F_w gilt für Wasser bis OK Gelände, das parallel zum Hang strömt (γ_w = ${gw} kN/m³).${anyM ? ' F_m gilt für Hangwasser mit Flurabstand d: Die Gleitfläche liegt an der Unterkante der obersten Schicht (Tiefe h_1), m ist der Anteil darüber, der im Wasser liegt.' : ''}`,
      `F_w applies to water up to ground level flowing parallel to the slope (γ_w = ${gw} kN/m³).${anyM ? ' F_m applies to slope water at a depth d: the slip surface lies at the bottom of the top layer (depth h_1), m is the part above it that lies in water.' : ''}`,
    ));
  }
  const shownF = new Map();
  for (const r of rows) {
    const idx = multi ? `,${r.nr}` : '';
    const phi = plainNum(r.phi);
    const gam = plainNum(r.gamma);
    const counts = r.case && CASE_TEXT[r.case] && (water || r.case !== 'dry') ? ` – ${L('zählt', 'counts')}: ${CASE_TEXT[r.case]()}` : '';
    if (multi) body += sub(tx(`Schicht ${r.nr}: φ = ${phi}°, γ = ${gam} kN/m³${counts}`, `Layer ${r.nr}: φ = ${phi}°, γ = ${gam} kN/m³${counts}`));
    else body += given(tx(`Schicht ${r.nr} an der Böschungsfläche: φ = ${phi}°, γ = ${gam} kN/m³, β = ${beta}°.`, `Layer ${r.nr} at the slope face: φ = ${phi}°, γ = ${gam} kN/m³, β = ${beta}°.`));
    const frac = `\\dfrac{\\tan ${phi}^\\circ}{\\tan ${beta}^\\circ}`;
    const base = tanD(phi) / tanD(beta);
    const fd = f.safe(r.Fdry);
    shownF.set(`dry${r.nr}`, [`F_{\\text{${S.tr}}${idx}}`, fd]);
    body += eq(line(`F_{\\text{${S.tr}}${idx}}`, '', frac, fd, '', base, false));
    if (water && finite(r.Fwet)) {
      const fw = f.safe(r.Fwet);
      shownF.set(`wet${r.nr}`, [`F_{w${idx}}`, fw]);
      body += eq(line(`F_{w${idx}}`, '', `\\dfrac{${gam} - ${gw}}{${gam}} \\cdot ${frac}`, fw, '', ((Number(gam) - Number(gw)) / Number(gam)) * base, false));
    }
    if (r.m !== null && r.m !== undefined && finite(r.m) && finite(r.Fm)) {
      const mi = mInputs(g, r.m);
      const m = f.ratio(r.m);
      if (mi) {
        const h1 = f.input(mi.h1);
        const dd = f.input(mi.d);
        const calc = (Number(h1) - Number(dd)) / Number(h1);
        body += eq(mi.raw < 0
          ? line('m', '', `\\max\\left(0,\\ \\dfrac{${h1} - ${dd}}{${h1}}\\right)`, m, '', Math.max(0, calc), false)
          : line('m', '', `\\dfrac{${h1} - ${dd}}{${h1}}`, m, '', calc, false));
      } else {
        body += eq(`m = ${m}`);
      }
      const fm = f.safe(r.Fm);
      shownF.set(`m${r.nr}`, [`F_{m${idx}}`, fm]);
      body += eq(line(`F_{m${idx}}`, '', `\\left(1 - ${m} \\cdot \\dfrac{${gw}}{${gam}}\\right) \\cdot ${frac}`, fm, '', (1 - (Number(m) * Number(gw)) / Number(gam)) * base, false));
    }
  }
  const gov = inf.governing;
  const ref = shownF.get(`${gov.case}${gov.nr}`);
  const Finf = f.safe(gov.F);
  body += res(ref ? `F_{\\infty} = ${ref[0]} = ${underlined(Finf)}` : `F_{\\infty} = ${underlined(Finf)}`);
  const caseText = (CASE_TEXT[gov.case] || CASE_TEXT.dry)();
  let reason;
  if (multi) {
    // je Schicht steht oben, welcher Fall zählt; hier nur, wie er gewählt wird und welche Schicht massgebend ist
    let rule = '';
    if (water && water.kind === 'level') rule = tx('Wasser zählt für eine Schicht, wenn der Spiegel ihren Teil der Böschungsfläche erreicht. ', 'Water counts for a layer if the water level reaches its part of the slope face. ');
    else if (water && water.kind === 'parallel') rule = tx('Bei Hangwasser zählt F_w, für die oberste Schicht über einer weiteren F_m. ', 'With slope water F_w counts, for the top layer above another one F_m. ');
    reason = `${rule}${tx(`Massgebend ist die Schicht mit dem kleinsten F: Schicht ${gov.nr} (${caseText}).`, `The layer with the smallest F governs: layer ${gov.nr} (${caseText}).`)}`;
  } else if (gov.case === 'm') reason = tx('Hangwasser mit Flurabstand: massgebend ist die Gleitfläche an der Unterkante der obersten Schicht (F_m).', 'Slope water below the surface: the slip surface at the bottom of the top layer governs (F_m).');
  else if (gov.case === 'wet') reason = tx('Das Wasser erreicht die Böschung: massgebend ist F mit Strömung parallel zum Hang (F_w).', 'The water reaches the slope face: F with seepage parallel to the slope governs (F_w).');
  else if (water) reason = tx('Das Wasser erreicht die Böschung nicht: massgebend ist F trocken.', 'The water does not reach the slope face: the dry F governs.');
  else reason = tx('Ohne Wasser gilt F trocken.', 'Without water the dry F applies.');
  body += given(reason);
  const anyC = rows.some((r) => finite(r.c) && r.c > 0);
  if (anyC) {
    const low = finite(gov.F) && gov.F < 1;
    body += given(tx(
      `Die Kohäsion bleibt im Überschlag unberücksichtigt (auf der sicheren Seite). Starrkörper und Gleitkreis rechnen mit ihr.${low ? ' Darum kann der Überschlag unter 1 liegen, obwohl die Böschung hält.' : ''}`,
      `Cohesion is ignored in this estimate (on the safe side). The rigid body and the slip circle take it into account.${low ? ' That is why the estimate can lie below 1 although the slope holds.' : ''}`,
    ));
  }
  if (ctx.explain) {
    body += why(tx('Woher kommt F = tan φ / tan β?', 'Where does F = tan φ / tan β come from?'), [
      tx('Eine Scheibe mit dem Gewicht G liegt auf der Gleitfläche mit der Neigung β: Normalkraft N = G · cos β, treibende Kraft T = G · sin β, Reibung R = N · tan φ. Das Verhältnis R/T ergibt tan φ / tan β – unabhängig von der Tiefe.',
        'A slice of weight G rests on the slip surface inclined at β: normal force N = G · cos β, driving force T = G · sin β, friction R = N · tan φ. The ratio R/T gives tan φ / tan β – independent of the depth.'),
      water ? tx('Strömt Wasser parallel zum Hang, mindert der Porenwasserdruck die Normalkraft: Statt γ zählt nur γ − γ_w (Gewicht unter Auftrieb), die treibende Kraft bleibt mit γ. Darum der Faktor (γ − γ_w)/γ.',
        'If water flows parallel to the slope, the pore pressure reduces the normal force: only γ − γ_w (buoyant weight) counts instead of γ, while the driving force stays with γ. Hence the factor (γ − γ_w)/γ.') : '',
    ]);
    if (anyC) {
      body += why(tx('Warum ohne Kohäsion?', 'Why without cohesion?'), [
        tx('Die Kohäsion wirkt je Fläche der Gleitfuge, das Gewicht wächst mit der Tiefe. Mit c hinge F davon ab, wie tief die Gleitfläche liegt – die einfache Formel gälte nicht mehr. Der Überschlag ist darum für Reibungsboden gedacht; c wegzulassen gibt ein zu kleines F, liegt also auf der sicheren Seite.',
          'Cohesion acts per area of the slip surface, while the weight grows with depth. With c, F would depend on how deep the slip surface lies – the simple formula would no longer hold. The estimate is therefore meant for frictional soil; leaving out c gives an F that is too small, so it is on the safe side.'),
      ]);
    }
  }
  addStep(ctx, title, body);
}

// ---------- Starrkörper mit ebener Gleitfuge ----------

// Teilflächen des Keils je Schicht (waagrechte Streifen): Der Keil ist das Dreieck Fuss – Kante – Austritt auf der
// Krone; seine Breite wächst linear mit der Höhe. Nur zur Anzeige; passt die Summe nicht zu w.G, entfällt sie.
function wedgeBands(g, w) {
  const toe = g.toe || { x: -g.L, y: 0 };
  const crest = g.crest || { x: 0, y: g.H };
  if (!w.exit || Math.abs(w.exit.y - g.H) > 1e-6 || Math.abs(crest.y - g.H) > 1e-6 || Math.abs(toe.y) > 1e-6) return null;
  const bK = w.exit.x - crest.x;
  if (!(bK > EPS) || !(g.H > EPS)) return null;
  const width = (y) => (bK * y) / g.H;
  const bands = [];
  for (const layer of g.layers || []) {
    const hi = Math.min(g.H, layer.yTop);
    const lo = Math.max(0, finite(layer.yBottom) ? layer.yBottom : -Infinity);
    if (hi - lo <= 1e-9) continue;
    const bo = width(hi);
    const bu = width(lo);
    const A = ((bo + bu) / 2) * (hi - lo);
    bands.push({ nr: layer.nr, gamma: layer.gamma, h: hi - lo, bo, bu, A, G: layer.gamma * A });
  }
  const sum = bands.reduce((s, b) => s + b.G, 0);
  if (!bands.length || Math.abs(sum - w.G) > 0.005 * Math.max(1, Math.abs(w.G))) return null;
  return { bK, bands };
}

// Breite der Auflast über dem Keil (zwischen Kante und Austritt), wenn sie P erklärt
function wedgeLoad(g, w) {
  const load = g.load;
  if (!load || !finite(load.q) || !(load.q > 0) || !w.exit) return null;
  const crestX = g.crest ? g.crest.x : 0;
  const x2 = finite(load.x2) ? load.x2 : Infinity;
  const from = Math.max(load.x1, crestX);
  const to = Math.min(x2, w.exit.x);
  const bP = Math.max(0, to - from);
  return Math.abs(load.q * bP - w.P) <= 1e-6 * Math.max(1, Math.abs(w.P)) ? { q: load.q, bP, from, to } : null;
}

function wedgeSteps(ctx, sl) {
  const w = sl.wedge;
  const g = sl.geometry;
  const f = ctx.f;
  const S = ctx.S;
  if (!w || !finite(w.F) || !finite(w.theta)) {
    hintStep(ctx, L('Ebene Gleitfuge durch den Fuss', 'Planar slip surface through the toe'), tx(
      'Für diese Eingaben gibt es keine gültige ebene Gleitfuge durch den Fuss.',
      'For this input there is no valid planar slip surface through the toe.',
    ));
    return;
  }
  const theta = f.theta(w.theta);
  const H = f.input(g.H);
  const hasP = finite(w.P) && Math.abs(w.P) > EPS;
  const hasU = finite(w.U) && Math.abs(w.U) > EPS;
  // 1 Lasten und Kräfte
  let body = note(tx(
    'Ein Erdkeil gleitet als starrer Körper auf einer ebenen Fuge durch den Böschungsfuss. Die Fuge endet oben auf der Krone. Probiert werden viele Neigungen θ; massgebend ist die mit der kleinsten Sicherheit.',
    'A soil wedge slides as a rigid body on a planar surface through the toe of the slope. The surface ends at the top on the crest. Many inclinations θ are tried; the one with the smallest factor of safety governs.',
  ));
  body += given(w.atLimit
    ? tx(`Kleinste Sicherheit am Rand θ → β = ${theta}° (Neigungen von der flachsten Fuge bis β abgetastet, dann verfeinert).`,
      `Smallest factor of safety at the limit θ → β = ${theta}° (inclinations from the flattest surface up to β scanned, then refined).`)
    : tx(`Kleinste Sicherheit bei θ = ${theta}° (Neigungen von der flachsten Fuge bis β abgetastet, dann verfeinert); die Fuge tritt bei x = ${f.len(w.exit.x)} m auf der Krone aus.`,
      `Smallest factor of safety at θ = ${theta}° (inclinations from the flattest surface up to β scanned, then refined); the surface exits on the crest at x = ${f.len(w.exit.x)} m.`));
  if (w.atLimit) {
    limitWedgeSteps(ctx, sl, body);
    return;
  }
  const onCrest = w.exit && Math.abs(w.exit.y - g.H) < 1e-6 && (!g.toe || Math.abs(g.toe.y) < 1e-6);
  const l = f.len(w.l);
  body += eq(onCrest
    ? line('l', '\\dfrac{H}{\\sin\\theta}', `\\dfrac{${H}}{\\sin ${theta}^\\circ}`, l, 'm', Number(H) / sinD(theta), false)
    : `l = ${l}${unit('m')}`);
  const bands = wedgeBands(g, w);
  const G = f.force(w.G);
  if (bands && bands.bands.length === 1) {
    const b = bands.bands[0];
    const bK = f.len(bands.bK);
    const gam = plainNum(b.gamma);
    body += eq(`${S.bK} = x_{\\text{${L('Austritt', 'exit')}}} = ${bK}${unit('m')}`);
    body += eq(line('G', `\\gamma \\cdot \\dfrac{${S.bK} \\cdot H}{2}`, `${gam} \\cdot \\dfrac{${bK} \\cdot ${H}}{2}`, G, 'kN/m', (Number(gam) * Number(bK) * Number(H)) / 2, false));
  } else if (bands) {
    body += note(tx(
      `Der Keil ist ein Dreieck mit der Breite ${S.bKt} = ${f.len(bands.bK)} m auf der Krone; seine Breite wächst linear mit der Höhe. Je Schicht ergibt das ein Trapez.`,
      `The wedge is a triangle of width ${S.bKt} = ${f.len(bands.bK)} m on the crest; its width grows linearly with height. Each layer gives a trapezoid.`,
    ));
    const terms = [];
    const rows = bands.bands.map((b) => {
      const Gi = f.force(b.G);
      terms.push(Gi);
      return `<tr>${td(b.nr, false)}${td(f.len(b.h))}${td(f.len(b.bo))}${td(f.len(b.bu))}${td(f.len(b.A))}${td(plainNum(b.gamma))}${td(Gi)}</tr>`;
    });
    body += tableHtml('gb-sol-wedge-bands', [th(escapeHtml(L('Schicht', 'Layer')), false), th('h'), th(escapeHtml(L('b oben', 'b top'))), th(escapeHtml(L('b unten', 'b bottom'))), th('A'), th('γ'), th('G<sub>i</sub> = γ · A')], rows);
    body += unitsLine(tx('h, b in m; A in m²; γ in kN/m³; G in kN/m', 'h, b in m; A in m²; γ in kN/m³; G in kN/m'));
    const sum = sumOf(terms);
    body += eq(line('G', '\\sum G_i', sum.tex, G, 'kN/m', sum.calc, false));
  } else {
    body += eq(`G = ${G}${unit('kN/m')}`);
    body += note(tx('G ist das Gewicht des Keils, Summe über die Lamellen der Fuge.', 'G is the weight of the wedge, summed over the slices of the surface.'));
  }
  if (hasP) {
    const lp = wedgeLoad(g, w);
    const P = f.force(w.P);
    if (lp) {
      const bP = f.len(lp.bP);
      body += eq(line('P', `q \\cdot ${S.bP}`, `${plainNum(lp.q)} \\cdot ${bP}`, P, 'kN/m', Number(plainNum(lp.q)) * Number(bP), false));
      body += note(tx(`Auf dem Keil liegt die Auflast zwischen x = ${f.len(lp.from)} und ${f.len(lp.to)} m.`, `The surcharge between x = ${f.len(lp.from)} and ${f.len(lp.to)} m lies on the wedge.`));
    } else {
      body += eq(`P = ${P}${unit('kN/m')}`);
    }
  } else if (g.load && g.load.q > 0) {
    body += note(tx('Die Auflast liegt ganz hinter dem Keil: P = 0.', 'The surcharge lies entirely behind the wedge: P = 0.'));
  }
  if (hasU) {
    body += eq(`U = ${f.force(w.U)}${unit('kN/m')}`);
    body += note(tx('U ist die Kraft des Porenwassers auf die Fuge (u entlang der Fuge aufsummiert).', 'U is the force of the pore water on the surface (u summed along the surface).'));
  } else if (g.water) {
    body += note(tx('Die Fuge liegt über dem Wasser: U = 0.', 'The surface lies above the water: U = 0.'));
  }
  const Gs = G;
  const Ps = hasP ? f.force(w.P) : '0';
  const Us = hasU ? f.force(w.U) : '0';
  const load = hasP ? `(${Gs} + ${Ps})` : Gs;
  const loadSym = hasP ? '(G + P)' : 'G';
  const GP = Number(Gs) + Number(Ps);
  const N = f.force(w.N);
  const T = f.force(w.T);
  body += res(line('N', `${loadSym} \\cdot \\cos\\theta${hasU ? ' - U' : ''}`, `${load} \\cdot \\cos ${theta}^\\circ${hasU ? ` - ${Us}` : ''}`, N, 'kN/m', GP * cosD(theta) - Number(Us)));
  body += res(line('T', `${loadSym} \\cdot \\sin\\theta`, `${load} \\cdot \\sin ${theta}^\\circ`, T, 'kN/m', GP * sinD(theta)));
  if (ctx.explain) {
    body += why(hasP ? tx('Warum zerlegt man G + P?', 'Why are G + P resolved?') : tx('Warum zerlegt man G?', 'Why is G resolved?'), [
      tx('Die Last des Keils wirkt lotrecht. Der Teil senkrecht zur Fuge (N) drückt sie zusammen und weckt Reibung; der Teil entlang der Fuge (T) treibt den Keil nach unten.',
        'The load of the wedge acts vertically. The part perpendicular to the surface (N) presses it together and mobilises friction; the part along the surface (T) drives the wedge down.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Lasten und Kräfte', 'Planar slip surface: loads and forces'), body);

  // 2 Widerstand und Sicherheit
  let body2 = note(tx(
    'Entlang der Fuge wirken Kohäsion und Reibung. Liegt die Fuge in mehreren Schichten, zählt jeder Abschnitt mit seinem c und φ.',
    'Cohesion and friction act along the surface. If it passes through several layers, each section counts with its own c and φ.',
  ));
  body2 += eq('R = \\sum \\left(c_i \\cdot l_i + N_i \\cdot \\tan\\varphi_i\\right)');
  const parts = Array.isArray(w.parts) ? w.parts.filter((p) => finite(p.R)) : [];
  const R = f.force(w.R);
  if (parts.length === 1) {
    const p = parts[0];
    const c = plainNum(p.c);
    const phi = plainNum(p.phi);
    const li = f.len(p.l);
    const Ni = f.force(p.N);
    // eine Zugkraft (N < 0) gibt keine Reibung
    const neg = p.N < 0;
    const calc = Number(c) * Number(li) + Math.max(0, Number(Ni)) * tanD(phi);
    body2 += res(neg
      ? line('R', 'c \\cdot l + \\max(0,\\ N) \\cdot \\tan\\varphi', `${c} \\cdot ${li} + 0 \\cdot \\tan ${phi}^\\circ`, R, 'kN/m', calc)
      : line('R', 'c \\cdot l + N \\cdot \\tan\\varphi', `${c} \\cdot ${li} + ${Ni} \\cdot \\tan ${phi}^\\circ`, R, 'kN/m', calc));
  } else if (parts.length > 1) {
    const terms = [];
    const rows = parts.map((p) => {
      const Ri = f.force(p.R);
      terms.push(Ri);
      return `<tr>${td(p.nr, false)}${td(f.len(p.l))}${td(plainNum(p.c))}${td(plainNum(p.phi))}${td(htmlNum(f.force(p.N)))}${td(htmlNum(Ri))}</tr>`;
    });
    body2 += tableHtml('gb-sol-wedge-parts', [th(escapeHtml(L('Schicht', 'Layer')), false), th('l<sub>i</sub>'), th('c<sub>i</sub>'), th('φ<sub>i</sub>'), th('N<sub>i</sub>'), th('R<sub>i</sub>')], rows);
    body2 += unitsLine(tx('l in m, c in kN/m², φ in °, N und R in kN/m; N_i = W_i · cos θ − U_i (W_i mit Auflast)', 'l in m, c in kN/m², φ in °, N and R in kN/m; N_i = W_i · cos θ − U_i (W_i with surcharge)'));
    if (parts.some((p) => p.N < 0)) body2 += note(tx('Ein Abschnitt mit N_i < 0 gibt keine Reibung (zählt mit N_i = 0).', 'A section with N_i < 0 gives no friction (counts with N_i = 0).'));
    const sum = sumOf(terms);
    body2 += res(line('R', '\\sum R_i', sum.tex, R, 'kN/m', sum.calc));
  } else {
    body2 += res(`R = ${underlined(`${R}${unit('kN/m')}`)}`);
  }
  const Fw = f.safe(w.F);
  body2 += res(Number(T) > 0
    ? line(`F_{\\text{${S.wedge}}}`, '\\dfrac{R}{T}', `\\dfrac{${R}}{${T}}`, Fw, '', Number(R) / Number(T))
    : `F_{\\text{${S.wedge}}} = \\dfrac{R}{T} = ${underlined(Fw)}`);
  body2 += scanTable(ctx, w);
  if (ctx.explain) {
    body2 += why(tx('Warum noch ein Gleitkreis?', 'Why a slip circle as well?'), [
      tx('Eine Ebene ist eine grobe Annahme für die Bruchfläche. Ein gekrümmter Gleitkreis findet meist einen ungünstigeren Weg durch den Boden; darum folgt das Verfahren nach Bishop.',
        'A plane is a rough assumption for the failure surface. A curved slip circle usually finds a less favourable path through the soil; that is why the method by Bishop follows.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Widerstand und Sicherheit', 'Planar slip surface: resistance and factor of safety'), body2);
}

// Minimum am Rand θ → β (ohne Kohäsion): Der Keil wird beliebig dünn, G, N, T und R gehen gegen 0 – Zahlen dazu
// wären nur Nullen. Gezeigt werden die Formeln und der Grenzwert F = R/T.
function limitWedgeSteps(ctx, sl, body) {
  const w = sl.wedge;
  const f = ctx.f;
  const S = ctx.S;
  const hasP = finite(w.P) && Math.abs(w.P) > 1e-6;
  const loadSym = hasP ? '(G + P)' : 'G';
  body += eq(`N = ${loadSym} \\cdot \\cos\\theta - U,\\qquad T = ${loadSym} \\cdot \\sin\\theta`);
  body += given(tx(
    'Am Rand θ → β fällt die Fuge mit der Böschungsfläche zusammen: Der Keil wird beliebig dünn, G, N und T gehen gegen 0. Es zählt nur noch das Verhältnis R/T.',
    'At the limit θ → β the surface coincides with the slope face: the wedge becomes arbitrarily thin, G, N and T tend to 0. Only the ratio R/T still counts.',
  ));
  if (ctx.explain) {
    body += why(tx('Warum liegt das Minimum am Rand?', 'Why is the minimum at the limit?'), [
      tx('Ohne Kohäsion wächst der Widerstand nur mit N. Je steiler die Fuge, desto kleiner R/T – am kleinsten, wenn sie in der Böschungsfläche liegt. Das ist die unendlich lange Böschung.',
        'Without cohesion the resistance only grows with N. The steeper the surface, the smaller R/T – smallest when it lies in the slope face. That is the infinite slope.'),
    ]);
  }
  addStep(ctx, L('Ebene Gleitfuge: Lasten und Kräfte', 'Planar slip surface: loads and forces'), body);

  let body2 = note(tx(
    'Entlang der Fuge wirken Kohäsion und Reibung. Liegt die Fuge in mehreren Schichten, zählt jeder Abschnitt mit seinem c und φ.',
    'Cohesion and friction act along the surface. If it passes through several layers, each section counts with its own c and φ.',
  ));
  body2 += eq('R = \\sum \\left(c_i \\cdot l_i + N_i \\cdot \\tan\\varphi_i\\right)');
  body2 += res(`F_{\\text{${S.wedge}}} = \\lim_{\\theta \\to \\beta} \\dfrac{R}{T} = ${underlined(f.safe(w.F))}`);
  body2 += given(tx(
    'Das Minimum liegt am Rand θ → β. Ohne Kohäsion gibt der Starrkörper dann den Wert der unendlich langen Böschung (F = tan φ / tan β, mit Wasser entsprechend kleiner).',
    'The minimum lies at the limit θ → β. Without cohesion the rigid body then gives the value of the infinite slope (F = tan φ / tan β, correspondingly smaller with water).',
  ));
  body2 += scanTable(ctx, w);
  addStep(ctx, L('Ebene Gleitfuge: Widerstand und Sicherheit', 'Planar slip surface: resistance and factor of safety'), body2);
}

// Abtastung F(θ) als kleine Tabelle (zugeklappt; in „Prüfung“ ausgeblendet). Höchstens 12 Werte, das Minimum fett.
function scanTable(ctx, w) {
  const scan = Array.isArray(w.scan) ? w.scan.filter((s) => finite(s.theta) && finite(s.F)) : [];
  if (scan.length < 3) return '';
  let best = 0;
  scan.forEach((s, i) => { if (s.F < scan[best].F) best = i; });
  const pick = new Set();
  const n = Math.min(12, scan.length);
  for (let k = 0; k < n; k++) pick.add(Math.round((k * (scan.length - 1)) / (n - 1)));
  pick.add(best);
  const list = [...pick].sort((a, b) => a - b).map((i) => ({ ...scan[i], best: i === best }));
  const cell = (text, strong) => td(strong ? `<strong>${text}</strong>` : text);
  const r1 = `<tr>${th('θ [°]', false)}${list.map((s) => cell(fixed(s.theta, 1), s.best)).join('')}</tr>`;
  const r2 = `<tr>${th('F', false)}${list.map((s) => cell(fixed(s.F, ctx.mid), s.best)).join('')}</tr>`;
  const summary = escapeHtml(L('Abtastung: F über der Neigung θ der Fuge', 'Scan: F against the inclination θ of the surface'));
  return `<details class="sol-details"><summary>${summary}</summary><div class="gb-table-wrap"><table class="sol-table gb-sol-scan"><tbody>${r1}${r2}</tbody></table></div></details>`;
}

// ---------- Gleitkreis nach Bishop ----------

const near = (a, b) => Math.abs(a - b) < 1e-6;
// F, mit dem m_α gerechnet ist: der Endwert; ohne Scherwiderstand (F = 0) wie der Rechenkern mit F = 1
const mF = (c) => (finite(c.F) && c.F > 0 ? c.F : 1);

function pointWhere(g, p, isEntry) {
  if (isEntry) return near(p.y, g.H) ? L('auf der Krone', 'on the crest') : L('auf der Böschung', 'on the slope face');
  if (g.toe && near(p.x, g.toe.x) && near(p.y, g.toe.y)) return L('im Fuss', 'at the toe');
  if (g.toe && near(p.y, g.toe.y) && p.x < g.toe.x) return L('vor dem Fuss', 'in front of the toe');
  return L('auf der Böschung', 'on the slope face');
}

function circleStep(ctx, sl) {
  const c = sl.circle;
  const g = sl.geometry;
  const f = ctx.f;
  const pt = (p) => `(${htmlNum(f.len(p.x))} | ${htmlNum(f.len(p.y))})`;
  let body = note(tx(
    'Gesucht ist der Kreis mit der kleinsten Sicherheit. Die Suche legt ein Raster über Mittelpunkt und Radius, rechnet jeden gültigen Kreis nach Bishop und verfeinert um die besten Kandidaten.',
    'We look for the circle with the smallest factor of safety. The search lays a grid over centre and radius, calculates each valid circle by Bishop and refines around the best candidates.',
  ));
  const search = c.search || {};
  if (finite(search.tested)) {
    const valid = finite(search.valid) ? search.valid : null;
    body += given(tx(
      `Untersucht: ${search.tested} Kreise${valid !== null ? `, davon ${valid} gültig` : ''}.`,
      `Examined: ${search.tested} circles${valid !== null ? `, ${valid} of them valid` : ''}.`,
    ));
  }
  if (finite(search.rounds) && search.rounds > 1) {
    body += note(tx(
      'Der beste Kreis lag zuerst am Rand des Suchbereichs; die Suche wurde darum tiefer bzw. weiter wiederholt.',
      'The best circle first lay at the edge of the search area; the search was therefore repeated deeper or wider.',
    ));
  }
  if (finite(g.minWidth)) {
    const H = f.input(g.H);
    const mw = f.len(g.minWidth);
    body += eq(line('b_{\\min}', '\\max(1,\\ 0.5 \\cdot H)', `\\max(1,\\ 0.5 \\cdot ${H})`, mw, 'm', Math.max(1, 0.5 * Number(H)), false));
    body += note(tx(
      'Gültig ist ein Kreis, wenn der Gleitkörper zwischen Ein- und Austritt mindestens b_min breit ist und der Bogen dazwischen unter dem Gelände liegt.',
      'A circle is valid if the sliding body is at least b_min wide between entry and exit and the arc in between lies below the ground surface.',
    ));
  }
  body += givenRes(`M\\,(x \\mid y) = (${f.len(c.center.x)} \\mid ${f.len(c.center.y)})${unit('m')},\\qquad R = ${f.len(c.R)}${unit('m')}`);
  if (c.entry && c.exit) {
    const width = f.len(c.entry.x - c.exit.x);
    body += given(tx(
      `Eintritt (rechts, ${pointWhere(g, c.entry, true)}) bei ${pt(c.entry)} m, Austritt (links, ${pointWhere(g, c.exit, false)}) bei ${pt(c.exit)} m; Breite des Gleitkörpers ${width} m.`,
      `Entry (right, ${pointWhere(g, c.entry, true)}) at ${pt(c.entry)} m, exit (left, ${pointWhere(g, c.exit, false)}) at ${pt(c.exit)} m; width of the sliding body ${width} m.`,
    ));
  }
  if ((sl.warnings || []).some((w) => w && w.code === 'slShallowC0')) {
    body += given(tx(
      `Ohne Kohäsion nähern sich flache Kreise nahe der Oberfläche dem Wert der unendlich langen Böschung. Gesucht wird darum erst ab einer Breite des Gleitkörpers von b_min${finite(g.minWidth) ? ` = ${f.len(g.minWidth)} m` : ''}.`,
      `Without cohesion, shallow circles close to the surface approach the value of the infinite slope. The search therefore starts at a width of the sliding body of b_min${finite(g.minWidth) ? ` = ${f.len(g.minWidth)} m` : ''}.`,
    ));
  }
  if (ctx.explain) {
    body += why(tx('Warum ein Kreis?', 'Why a circle?'), [
      tx('Bruchflächen in Böschungen sind oft etwa kreisförmig gekrümmt. Ein Kreis ist mit Mittelpunkt und Radius einfach beschrieben, und um seinen Mittelpunkt lassen sich die Kräfte bequem summieren. So kann man sehr viele Kreise durchrechnen und den ungünstigsten nehmen.',
        'Failure surfaces in slopes are often roughly circular. A circle is simply described by its centre and radius, and the forces can conveniently be summed about its centre. So very many circles can be calculated and the least favourable one taken.'),
    ]);
  }
  addStep(ctx, L('Massgebender Gleitkreis', 'Governing slip circle'), body);
}

function slicesStep(ctx, sl) {
  const c = sl.circle;
  const f = ctx.f;
  const S = ctx.S;
  const slices = c.slices;
  const hasP = slices.some((s) => finite(s.P) && Math.abs(s.P) > EPS) || Boolean(sl.geometry.load && sl.geometry.load.q > 0);
  const hasU = slices.some((s) => finite(s.U) && Math.abs(s.U) > EPS) || Boolean(sl.geometry.water);
  const load = hasP ? '(W_i + P_i)' : 'W_i';
  const net = hasP || hasU ? `(W_i${hasP ? ' + P_i' : ''}${hasU ? ' - U_i' : ''})` : 'W_i';
  const Zi = `${S.Z}_i`;
  const Ai = `${S.A}_i`;
  const ma = 'm_{\\alpha,i}';
  let body = note(tx(
    `Der Gleitkörper wird in ${slices.length} lotrechte Lamellen geteilt: gleich breite, dazu Grenzen an den Knicken des Geländes${hasP ? ', an den Schichtgrenzen und an den Rändern der Auflast' : ' und an den Schichtgrenzen'} und schmalere an den steilen Enden des Kreises (höchstens 5° Bogen je Lamelle). Jede Lamelle liegt mit ihrer Basis in einer Schicht.`,
    `The sliding body is divided into ${slices.length} vertical slices: equal widths, plus boundaries at the kinks of the ground surface${hasP ? ', at the layer boundaries and at the edges of the surcharge' : ' and at the layer boundaries'}, and narrower ones at the steep ends of the circle (at most 5° of arc per slice). The base of each slice lies in one layer.`,
  ));
  body += eq(`F = \\dfrac{\\sum ${Zi} / ${ma}}{\\sum ${Ai}}`);
  body += eq(`${Zi} = c_i \\cdot b_i + ${net} \\cdot \\tan\\varphi_i,\\qquad ${Ai} = ${load} \\cdot \\sin\\alpha_i`);
  body += eq(`${ma} = \\cos\\alpha_i + \\dfrac{\\sin\\alpha_i \\cdot \\tan\\varphi_i}{F},\\qquad \\sin\\alpha_i = \\dfrac{x_i - x_M}{R}${hasU ? ',\\qquad U_i = u_i \\cdot b_i' : ''}`);
  body += given(tx(
    `${S.Z}_i: Widerstand der Lamelle aus Kohäsion und Reibung (ohne m_α), ${S.A}_i: ihr Antrieb. α ist die Neigung der Basis, positiv rechts vom Mittelpunkt (dort treibt die Lamelle), negativ links davon (dort hält sie). F steht auf beiden Seiten (in m_α).`,
    `${S.Z}_i: resistance of the slice from cohesion and friction (without m_α), ${S.A}_i: its driving force. α is the inclination of the base, positive right of the centre (there the slice drives), negative left of it (there it resists). F appears on both sides (in m_α).`,
  ));
  // Tabelle
  const head = [th('i', false), th('b'), th('h'), th('α'), th('W')];
  if (hasP) head.push(th('P'));
  if (hasU) head.push(th('U = u·b'));
  head.push(th('φ'), th('c'), th('m<sub>α</sub>'), th(`${S.Z}`), th(`${S.Z}/m<sub>α</sub>`), th(`${S.A}`));
  const rows = slices.map((s) => {
    const cells = [td(s.i, false), td(f.len(s.b)), td(f.len(s.h)), td(htmlNum(f.alpha(s.alpha))), td(f.force(s.W))];
    if (hasP) cells.push(td(f.force(s.P)));
    if (hasU) cells.push(td(f.force(s.U)));
    cells.push(td(plainNum(s.phi)), td(plainNum(s.c)), td(f.mAlpha(s.mAlpha)), td(htmlNum(f.force(s.num))), td(htmlNum(f.force(s.resist))), td(htmlNum(f.force(s.drive))));
    return `<tr data-slice="${s.i}">${cells.join('')}</tr>`;
  });
  const sums = c.sums || {};
  const numSum = slices.reduce((t, s) => t + (finite(s.num) ? s.num : 0), 0);
  const bSum = slices.reduce((t, s) => t + (finite(s.b) ? s.b : 0), 0);
  const footCells = [td('Σ', false), td(f.len(bSum)), td(''), td(''), td(f.force(sums.W))];
  if (hasP) footCells.push(td(f.force(sums.P)));
  if (hasU) footCells.push(td(f.force(sums.U)));
  footCells.push(td(''), td(''), td(''), td(htmlNum(f.force(numSum))), td(htmlNum(f.force(sums.resist))), td(htmlNum(f.force(sums.drive))));
  const foot = `<tr class="sum">${footCells.join('')}</tr>`;
  const table = tableHtml('gb-sol-slices', head, rows, foot);
  const units = unitsLine(tx(
    `b, h in m; α, φ in °; c in kN/m²; W${hasP ? ', P' : ''}${hasU ? ', U' : ''}, ${S.Z}, ${S.A} in kN/m; m_α mit F = ${f.safe(mF(c))}`,
    `b, h in m; α, φ in °; c in kN/m²; W${hasP ? ', P' : ''}${hasU ? ', U' : ''}, ${S.Z}, ${S.A} in kN/m; m_α with F = ${f.safe(mF(c))}`,
  ));
  if (ctx.mode === 'overview') {
    const summary = escapeHtml(L(`Lamellentabelle (${slices.length} Lamellen)`, `Table of slices (${slices.length} slices)`));
    body += `<details class="sol-details gb-sol-slices-box"><summary>${summary}</summary>${table}${units}</details>`;
  } else {
    body += table + units;
  }
  // eine Lamelle mit Zahlen: die mit dem grössten Antrieb
  const ex = slices.reduce((best, s) => (finite(s.drive) && (!best || s.drive > best.drive) ? s : best), null);
  if (ex) body += exampleSlice(ctx, c, ex, hasP, hasU);
  body += res(`\\sum ${Zi} / ${ma} = ${underlined(`${f.force(sums.resist)}${unit('kN/m')}`)}`);
  body += res(`\\sum ${Ai} = ${underlined(`${f.force(sums.drive)}${unit('kN/m')}`)}`);
  if (ctx.explain) {
    body += why(tx('Warum Lamellen?', 'Why slices?'), [
      tx('Über dem Kreis ändern sich Höhe, Boden, Wasser und Neigung der Gleitfläche. In einer schmalen Lamelle ist das jeweils fast gleich: Man rechnet jede Lamelle für sich und zählt zusammen.',
        'Height, soil, water and the inclination of the slip surface change along the circle. Within a narrow slice they are almost constant: each slice is calculated on its own and the results are added.'),
      tx('Lamellen links vom Mittelpunkt haben ein negatives α: Ihr Gewicht wirkt gegen das Gleiten, ihr Antrieb ist negativ.',
        'Slices left of the centre have a negative α: their weight acts against sliding, their driving force is negative.'),
    ]);
  }
  addStep(ctx, L('Lamellen nach Bishop', 'Slices by Bishop'), body);
}

function exampleSlice(ctx, c, s, anyP, anyU) {
  const f = ctx.f;
  const S = ctx.S;
  const i = s.i;
  // nur, was an dieser Lamelle wirkt (keine Zeile „U = 0.00 · 0.13 = 0.00“)
  const hasP = anyP && finite(s.P) && s.P > EPS;
  const hasU = anyU && finite(s.U) && s.U > EPS;
  const b = f.len(s.b);
  const cc = plainNum(s.c);
  const phi = plainNum(s.phi);
  const a = f.alpha(s.alpha);
  const W = f.force(s.W);
  const P = hasP ? f.force(s.P) : '0';
  const U = hasU ? f.force(s.U) : '0';
  const F = f.safe(mF(c));
  let out = sub(tx(`Beispiel: Lamelle ${i} (grösster Antrieb)`, `Example: slice ${i} (largest driving force)`));
  if (hasU && finite(s.u)) {
    const u = f.force(s.u);
    out += eq(line(`U_{${i}}`, `u_{${i}} \\cdot b_{${i}}`, `${u} \\cdot ${b}`, U, 'kN/m', Number(u) * Number(b), false));
  }
  const netNum = hasP || hasU ? `(${W}${hasP ? ` + ${P}` : ''}${hasU ? ` - ${U}` : ''})` : W;
  const netCalc = Number(W) + Number(P) - Number(U);
  const Z = f.force(s.num);
  out += eq(line(`${S.Z}_{${i}}`, '', `${cc} \\cdot ${b} + ${netNum} \\cdot \\tan ${phi}^\\circ`, Z, 'kN/m', Number(cc) * Number(b) + netCalc * tanD(phi), false));
  const A = f.force(s.drive);
  const loadNum = hasP ? `(${W} + ${P})` : W;
  out += eq(line(`${S.A}_{${i}}`, '', `${loadNum} \\cdot \\sin ${a}^\\circ`, A, 'kN/m', (Number(W) + Number(P)) * sinD(a), false));
  const m = f.mAlpha(s.mAlpha);
  out += eq(line(`m_{\\alpha,${i}}`, '', `\\cos ${a}^\\circ + \\dfrac{\\sin ${a}^\\circ \\cdot \\tan ${phi}^\\circ}{${F}}`, m, '', cosD(a) + (sinD(a) * tanD(phi)) / Number(F), false));
  const r = f.force(s.resist);
  out += eq(line(`\\dfrac{${S.Z}_{${i}}}{m_{\\alpha,${i}}}`, '', `\\dfrac{${Z}}{${m}}`, r, 'kN/m', Number(Z) / Number(m), false));
  return out;
}

function iterationStep(ctx, sl) {
  const c = sl.circle;
  const f = ctx.f;
  const S = ctx.S;
  const its = Array.isArray(c.iterations) ? c.iterations.filter(finite) : [];
  const ma = 'm_{\\alpha,i}';
  let body = note(tx(
    'F steht auf beiden Seiten der Gleichung. Man schätzt F, rechnet damit m_α und ein neues F, nimmt den Mittelwert aus altem und neuem Wert und wiederholt, bis sich F nicht mehr ändert.',
    'F appears on both sides of the equation. One estimates F, uses it to calculate m_α and a new F, takes the mean of the old and the new value and repeats until F no longer changes.',
  ));
  body += eq(`F_{\\text{${L('neu', 'new')}}} = \\dfrac{\\sum ${S.Z}_i / ${ma}(F_k)}{\\sum ${S.A}_i},\\qquad F_{k+1} = \\dfrac{F_k + F_{\\text{${L('neu', 'new')}}}}{2}`);
  if (its.length) {
    body += given(tx(
      `Start mit F_0 = ${plainNum(its[0])}. Schluss, sobald F_neu und F_k um weniger als 10⁻⁶ (relativ) voneinander abweichen; dann gilt F = F_neu.`,
      `Start with F_0 = ${plainNum(its[0])}. Stop as soon as F_new and F_k differ by less than 10⁻⁶ (relative); then F = F_new.`,
    ));
    const term = (k) => `F_{${k}} = ${f.iter(its[k])}`;
    let list;
    if (its.length <= 8) list = its.map((_, k) => term(k));
    else list = [0, 1, 2, 3].map(term).concat(['\\dots'], [its.length - 3, its.length - 2, its.length - 1].map(term));
    body += eq(list.join(',\\qquad '));
    const steps = its.length - 1;
    body += note(tx(`${steps} ${steps === 1 ? 'Schritt' : 'Schritte'} bis zur Toleranz.`, `${steps} ${steps === 1 ? 'step' : 'steps'} to the tolerance.`));
  } else {
    // ohne Scherwiderstand (φ = 0 und c = 0) gibt es nichts zu iterieren
    body += given(tx('Ohne Scherwiderstand (φ = 0 und c = 0) ist F = 0; es gibt nichts zu iterieren (m_α mit F = 1).', 'Without shear resistance (φ = 0 and c = 0) F = 0; there is nothing to iterate (m_α with F = 1).'));
  }
  const sums = c.sums || {};
  const a = f.force(sums.resist);
  const b = f.force(sums.drive);
  const Fshown = fixed(c.F, ctx.Fdigits);
  body += res(line(`F_{\\text{${S.circle}}}`, `\\dfrac{\\sum ${S.Z}_i / ${ma}}{\\sum ${S.A}_i}`, `\\dfrac{${a}}{${b}}`, Fshown, '', Number(a) / Number(b)));
  body += note(tx('Mit diesem F ergeben beide Seiten der Gleichung denselben Wert: Die Tabelle oben ist damit gerechnet.', 'With this F both sides of the equation give the same value: the table above is calculated with it.'));
  if (ctx.explain) {
    body += why(tx('Warum die Mittelung?', 'Why the averaging?'), [
      tx('Ohne Mittelung kann die Folge hin und her springen. Der Mittelwert aus altem und neuem F dämpft das, die Folge läuft ruhig auf den Endwert zu.',
        'Without averaging the sequence can jump back and forth. The mean of the old and the new F damps this, and the sequence approaches the final value smoothly.'),
    ]);
  }
  addStep(ctx, L('Iteration und Sicherheit', 'Iteration and factor of safety'), body);
}

// ---------- Nachweis ----------

function proofStep(ctx, sl) {
  const f = ctx.f;
  const S = ctx.S;
  const title = L('Nachweis der Standsicherheit', 'Stability check');
  const v = sl.verdict;
  if (!v || !finite(v.F) || !finite(v.Freq)) {
    hintStep(ctx, title, tx('Ohne gültigen Gleitkreis gibt es keinen Nachweis.', 'Without a valid slip circle there is no check.'));
    return;
  }
  const ok = Boolean(v.ok);
  let body = note(tx(
    'Massgebend ist der Gleitkreis nach Bishop: Er berücksichtigt Kohäsion, Schichten, Wasser und Auflast. F_min ist die kleinste Sicherheit aller untersuchten Kreise; sie muss mindestens F_erf erreichen.',
    'The slip circle by Bishop governs: it accounts for cohesion, layers, water and surcharge. F_min is the smallest factor of safety of all circles examined; it must reach at least F_req.',
  ));
  const inf = sl.infinite && sl.infinite.governing && finite(sl.infinite.governing.F) ? sl.infinite.governing.F : null;
  const wedge = sl.wedge && finite(sl.wedge.F) ? sl.wedge.F : null;
  const compare = [];
  if (inf !== null) compare.push(`F_{\\infty} = ${f.safe(inf)}`);
  if (wedge !== null) compare.push(`F_{\\text{${S.wedge}}} = ${f.safe(wedge)}`);
  compare.push(`F_{\\text{${S.circle}}} = ${fixed(v.F, ctx.Fdigits)}`);
  body += eq(compare.join(',\\qquad '));
  const t = verdictTexts(v.F, v.Freq, ok, ctx.mid, 'ge', 'exact');
  body += verdictRow(res(`F_{\\min} = F_{\\text{${S.circle}}} = ${underlined(t.value)} ${ok ? '\\ge' : '<'} \\mathord{F_{\\text{${S.erf}}} = ${t.limit}${checkMark(ok)}}`), ok);
  if (v.F < 1) {
    body += given(tx(
      'F < 1: Die Böschung ist rechnerisch nicht standsicher – die treibenden Kräfte überwiegen. Sie muss flacher werden, entlastet oder gestützt werden (z. B. Auflast weiter weg, Wasser absenken, Stützkörper am Fuss).',
      'F < 1: the slope is not stable by calculation – the driving forces prevail. It has to be flattened, unloaded or supported (e.g. surcharge further away, lower the water, berm at the toe).',
    ));
  } else if (!ok) {
    body += given(tx(
      `Die erforderliche Sicherheit F_${S.erf} = ${plainNum(v.Freq)} ist nicht erreicht. Abhilfe: Böschung flacher, Auflast weiter weg oder kleiner, Wasser absenken.`,
      `The required factor of safety F_${S.erf} = ${plainNum(v.Freq)} is not reached. Remedies: flatter slope, surcharge further away or smaller, lower the water.`,
    ));
  } else {
    body += note(tx('Die Böschung ist mit der geforderten Sicherheit standsicher.', 'The slope is stable with the required factor of safety.'));
  }
  if (inf !== null && inf < v.F - 1e-9) {
    const gov = sl.infinite.governing;
    const row = (sl.infinite.rows || []).find((r) => r.nr === gov.nr) || {};
    const cohesion = finite(row.c) && row.c > 0;
    const wetLevel = gov.case === 'wet' && sl.geometry.water && sl.geometry.water.kind === 'level';
    const why1 = [];
    if (cohesion) why1.push(L('lässt die Kohäsion weg', 'leaves out the cohesion'));
    if (wetLevel) why1.push(L('rechnet mit Wasser bis OK Gelände', 'assumes water up to ground level'));
    body += note(tx(
      `Die unendlich lange Böschung gibt hier ein kleineres F. Sie ist nur ein Überschlag für einen sehr langen, gleichmässigen Hang${why1.length ? ` und ${why1.join(' und ')}` : ''}.${!cohesion ? ' Ohne Kohäsion nähern sich flache Kreise nahe der Oberfläche diesem Wert.' : ''}`,
      `The infinite slope gives a smaller F here. It is only an estimate for a very long, uniform slope${why1.length ? ` and ${why1.join(' and ')}` : ''}.${!cohesion ? ' Without cohesion shallow circles close to the surface approach this value.' : ''}`,
    ));
  }
  if (wedge !== null && wedge < v.F - 1e-9) {
    body += note(tx(
      'Die ebene Gleitfuge gibt hier ein kleineres F als der Kreis: Auch dieser Bruchmechanismus verdient Beachtung.',
      'The planar slip surface gives a smaller F than the circle here: this failure mechanism also deserves attention.',
    ));
  }
  if (ctx.explain) {
    body += why(tx('Warum ist der Kreis massgebend?', 'Why does the circle govern?'), [
      tx('Die unendlich lange Böschung kennt weder Höhe noch Kohäsion, die ebene Gleitfuge nur eine Form der Bruchfläche. Der Gleitkreis rechnet Lamelle für Lamelle mit Boden, Wasser und Auflast und probiert sehr viele Kreise durch – er findet die ungünstigste Bruchfläche dieser Form.',
        'The infinite slope knows neither height nor cohesion, the planar surface only one shape of failure surface. The slip circle calculates slice by slice with soil, water and surcharge and tries very many circles – it finds the least favourable failure surface of this shape.'),
      tx('F ist das Verhältnis von haltenden zu treibenden Kräften entlang der Bruchfläche. F = 1 heisst: gerade noch im Gleichgewicht. F_erf verlangt eine Reserve dazu.',
        'F is the ratio of resisting to driving forces along the failure surface. F = 1 means: just in equilibrium. F_req demands a reserve on top.'),
    ]);
  }
  addStep(ctx, title, body);
}

// Hinweis oben bei 0/1 Stellen (wie Spundwand und Erddruck)
function roundingLine(d) {
  const text = d === 1
    ? L('Ergebnisse mit 1 Nachkommastelle wie in der Karte; Kräfte mit drei gültigen Ziffern, Längen und Sicherheiten mit zwei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results with 1 decimal place as in the card; forces with three significant digits, lengths and factors of safety with two decimal places so that the calculation can be followed.')
    : L('Ergebnisse ohne Nachkommastellen wie in der Karte; Kräfte mit drei gültigen Ziffern, Längen und Sicherheiten mit zwei Nachkommastellen, damit sich die Rechnung nachvollziehen lässt.', 'Results without decimal places as in the card; forces with three significant digits, lengths and factors of safety with two decimal places so that the calculation can be followed.');
  return `<p class="gb-muted sol-rounding">${escapeHtml(text)}</p>`;
}

// ---------- Einstieg ----------

export function slopeSolution(model, sl, opts = {}) {
  const ctx = solutionContext(opts && typeof opts === 'object' ? opts : {});
  ctx.model = model;
  ctx.f = formats(ctx);
  ctx.S = symbols();
  const title = L('Böschung', 'Slope');
  try {
    if (!sl || typeof sl !== 'object' || !sl.geometry) {
      hintStep(ctx, title, escapeHtml(L('Noch kein Ergebnis der Böschung – zuerst die Eingaben vervollständigen.', 'No slope result yet – complete the input first.')));
      return finish(ctx);
    }
    if (!sl.ok || !sl.circle || !Array.isArray(sl.circle.slices)) {
      const errors = Array.isArray(sl.errors) ? sl.errors : [];
      const list = errors.length ? msgList(errors, ctx.d) : escapeHtml(L('Es wurde kein gültiger Gleitkreis gefunden.', 'No valid slip circle was found.'));
      hintStep(ctx, title, `${escapeHtml(L('Noch nicht berechenbar:', 'Not yet calculable:'))}<br>${list}`);
      return finish(ctx);
    }
    if (!Array.isArray(sl.warnings)) sl = { ...sl, warnings: [] };
    const v = sl.verdict;
    // Stellen der Sicherheit des Kreises: wie im Nachweis (Zahl passt zum Urteil)
    ctx.Fdigits = v && finite(v.F) && finite(v.Freq) ? verdictTexts(v.F, v.Freq, Boolean(v.ok), ctx.mid, 'ge', 'exact').digits : ctx.mid;
    if (ctx.d < 2) ctx.blocks.push(roundingLine(ctx.d));

    ctx.part = 'slopeGeo';
    slopeStep(ctx, sl, model);
    soilStep(ctx, sl);
    ctx.part = 'slopeInf';
    infiniteStep(ctx, sl);
    ctx.part = 'slopeWedge';
    wedgeSteps(ctx, sl);
    ctx.part = 'slopeCircle';
    circleStep(ctx, sl);
    slicesStep(ctx, sl);
    iterationStep(ctx, sl);
    ctx.part = 'slopeProof';
    proofStep(ctx, sl);
    return finish(ctx);
  } catch (error) {
    // Nie den ganzen Lösungsweg verlieren: was schon steht, bleibt; dazu ein Hinweis
    if (typeof console !== 'undefined' && opts && opts.debug) console.error(error);
    ctx.part = null;
    hintStep(ctx, title, escapeHtml(L('Dieser Teil des Lösungswegs liess sich nicht erstellen.', 'This part of the worked solution could not be created.')));
    return finish(ctx);
  }
}
