// Schaler – Rechnen und Ergebnis zusammenfassen: computeAll (Prüfen + Rechnen), Kurzergebnis (Urteil, Werte in
// Gruppen und Nachweiszeilen, Bausteine in result-kit.js), Hinweise zum Gültigkeitsbereich, Quellenliste. Ohne DOM
// (Strings), damit die Tests sie prüfen.
import { fixed, escapeHtml } from '../shared/format.js';
import { L } from './i18n.js';
import { validate } from './model.js';
import { rateMethod } from './pressure.js';
import { computeFormwork, TIES } from './formwork.js';
import { computeBuoyancy } from './buoyancy.js';
import { computeTrench } from './trench.js';
import { trenchSummaryHtml, trenchMessages, trenchSourceItems, trenchChecks } from './trench-solution.js';
import { methodName, byWalerText, slowerText, lowerFirst, dropValue, reqText } from './solution.js';
import { catalogSourcesHtml, nm, stackText } from './catalog.js';
import { resultHtml, panel, subs, verdictOf } from './result-kit.js';

const f = (v, d = 2) => fixed(v, d);

export function computeAll(model) {
  const issues = validate(model);
  if (issues.length) return { issues };
  if (model.mode === 'buoyancy') return { issues, buoy: computeBuoyancy(model.buoyancy) };
  if (model.mode === 'trench') {
    const trench = computeTrench(model.trench);
    return trench.ok ? { issues, trench } : { issues: [{ path: 'trench.levels', text: L('Die Wand ist nicht stabil gelagert: Lagen und Fuss prüfen.', 'The wall is not supported in a stable way: check the levels and the toe.') }] };
  }
  const fw = computeFormwork(model);
  if (fw.tooClose) {
    const d = fw.tooClose.design;
    const text = fw.brace
      ? L(`Anker zu schwach: Bockabstand e = ${f(d.anchorF)} / ${f(d.anchor.FA)} = ${f(d.eReq, 3)} m, also unter 5 cm. Stärkeren Anker oder mehr Anker je Bock wählen.`, `Anchor too weak: frame spacing e = ${f(d.anchorF)} / ${f(d.anchor.FA)} = ${f(d.eReq, 3)} m, i.e. below 5 cm. Choose a stronger anchor or more anchors per frame.`)
      : L(`Anker zu schwach: Abstand a = ${f(d.F)} / ${f(d.governing.R)} = ${f(d.aReq, 3)} m, also unter 5 cm. Stärkeren Anker wählen.`, `Tie too weak: spacing a = ${f(d.F)} / ${f(d.governing.R)} = ${f(d.aReq, 3)} m, i.e. below 5 cm. Choose a stronger tie.`);
    return { issues: [{ path: fw.tooClose.path, text }] };
  }
  if (!fw.ok) return { issues: [{ path: 'system.gurts', text: L('Das System ist nicht stabil: mindestens zwei verschiedene Gurte nötig.', 'The system is not stable: at least two different walers are needed.') }] };
  return { issues, fw };
}

// Zahl der Warnungen in der Liste unter dem Ergebnis (steht im Kopf der Karte)
// msgs: die schon erstellte Liste (app.js), sonst neu erstellen
const warnCount = (model, all, msgs) => (msgs || messages(model, all)).filter((x) => x.kind === 'warn').length;

// Karte „Ergebnis“: Kopf mit Gesamturteil, Werte in Gruppen (Druck, Kräfte, System), Nachweiszeilen (result-kit.js)
export function summaryHtml(model, all, msgs = null) {
  if (all.trench) return trenchSummaryHtml(model, all.trench, { warnings: warnCount(model, all, msgs) });
  if (all.buoy) {
    const r = all.buoy;
    const h = r.holder;
    const rows = [];
    // Abstand grösser als das Teil (eine Halterung genügt): keinen Abstand von z. B. 50 m bei 1 m Rohr nennen
    if (h) rows.push({ name: L('Halterungen', 'Hold-downs'), value: `${h.count} × ${f(h.F)} kN`, sub: h.e ? (h.e < h.l ? L(`Abstand ${f(h.e)} m`, `spacing ${f(h.e)} m`) : L(`Abstand e ≥ Länge l = ${f(h.l)} m`, `spacing e ≥ length l = ${f(h.l)} m`)) : '' });
    // TB13: Einzahl nur bei einem einzigen Teil (Summe der Stückzahlen), sonst Mehrzahl wie im Lösungsweg
    const many = r.rows.reduce((s, x) => s + (x.item.n || 1), 0) > 1;
    const floatText = many ? L('Teile schwimmen auf: Halterung nötig', 'Parts float: hold-down needed') : L('Teil schwimmt auf: Halterung nötig', 'Part floats: hold-down needed');
    const holdText = many ? L('Eigengewicht hält die Teile', 'Self-weight holds the parts') : L('Eigengewicht hält das Teil', 'Self-weight holds the part');
    const checks = [{ title: L('Auftrieb', 'Uplift'), bar: false, state: r.floats ? 'warn' : 'good', warn: floatText, verdict: r.floats ? '' : `✓ ${holdText}` }];
    return resultHtml({
      checks,
      showChecks: false,
      head: {
        warnings: warnCount(model, all, msgs),
        title: r.floats ? floatText : holdText,
        sub: r.floats ? (h ? L(`${h.count} Halterung${h.count > 1 ? 'en' : ''} zu ${f(h.F)} kN`, `${h.count} hold-down${h.count > 1 ? 's' : ''} of ${f(h.F)} kN`) : L('Resultierende nach oben', 'Resultant upwards')) : L('Keine Halterung gegen Auftrieb nötig', 'No hold-down against uplift needed'),
        side: { sym: 'F<sub>res</sub>', value: f(r.res, 3), unit: 'kN', sub: r.floats ? L('nach oben', 'upwards') : L('≤ 0: Eigengewicht hält', '≤ 0: self-weight holds') }, // TB12: Vorzeichen und Richtung nicht doppelt
      },
      panels: [
        panel(L('Auftrieb', 'Uplift'), { main: { sym: 'F<sub>A</sub>', value: f(r.FA, 3), unit: 'kN', sub: L('Wichte × verdrängtes Volumen', 'unit weight × displaced volume') } }),
        panel(L('Eigengewicht', 'Self-weight'), { main: { sym: 'G', value: f(r.G, 3), unit: 'kN', sub: many ? L('hält die Teile unten', 'holds the parts down') : L('hält das Teil unten', 'holds the part down') } }),
        panel(L('Resultierende', 'Resultant'), { main: { sym: 'F<sub>res</sub>', value: f(r.res, 3), unit: 'kN', sub: r.floats ? L('nach oben – halten', 'upwards – hold down') : L('Eigengewicht hält', 'self-weight holds') }, rows }),
      ],
    });
  }
  const r = all.fw;
  const pr = r.pressure;
  const withHs = rateMethod(model.pressure.method);
  const perM = r.column ? L('je m Seitenbreite', 'per m of side width') : L('je m Wandlänge', 'per m of wall length');

  // Druck
  const pressureRows = [{ name: L('Verfahren', 'Method'), value: methodName(model.pressure.method) }];
  if (withHs) pressureRows.push({ name: `h<sub>s</sub> · ${L('hydrostatische Höhe', 'hydrostatic height')}`, value: `${f(pr.hs)} m` });
  if (r.rate && r.rate.v) pressureRows.push({ name: `v · ${L('Steiggeschwindigkeit', 'Rate of rise')}`, value: `${f(r.rate.v)} m/h` });
  const pressurePanel = panel(L('Druck', 'Pressure'), { main: { sym: 'σ<sub>max</sub>', label: model.pressure.method === 'liquid' ? L('Flüssigkeitsdruck', 'Liquid pressure') : L('Frischbetondruck', 'Fresh concrete pressure'), value: f(pr.sigma), unit: 'kN/m²' }, rows: pressureRows });

  // Kräfte
  const where = r.panel ? (r.brace ? L('je m Wandlänge an den Riegeln (Höhe der Ankerlagen)', 'per m of wall length at the walers (tie levels)') : L('je m Wandlänge an den Ankerlagen', 'per m of wall length at the tie levels')) : perM;
  // Fusslager als Hülle (formwork.js): je Gurt der grössere Wert aus „Fuss fest“ und „Fuss nachgiebig“
  const envelope = !!(r.foot && r.foot.soft && !r.foot.same);
  const forceRows = [{ cap: `${L('Lagerkräfte', 'Reactions')} · ${where}` }, ...r.reactions.map((x) => ({ name: x.name, value: `${f(x.R).replace('-', '−')} kN/m`, ...(x.out ? { sub: L('fällt aus (würde Druck bekommen) – ohne diesen Anker gerechnet', 'drops out (would get compression) – calculated without this tie') } : envelope ? { sub: L(`Fuss fest ${f(x.fixed)} · nachgiebig ${f(x.soft)}`, `rigid foot ${f(x.fixed)} · yielding ${f(x.soft)}`) } : {}) }))];
  const forcePanel = panel(L('Kräfte', 'Forces'), { main: { sym: 'F', label: L('Resultierende', 'Resultant'), value: f(r.resultants.F), unit: 'kN/m', sub: perM }, rows: forceRows });

  // System: Abstand von Ankern bzw. Böcken als Hauptwert, der Rest als Zeilen
  let main = null;
  const rows = [];
  const put = (hero, row) => { if (main) rows.push(row); else main = hero; };
  if (r.panel) rows.push({ name: nm(r.panel.name), value: stackText(r.panel.stack), sub: L(`Ankerlagen ${r.gurts.map((y) => fm(y)).join(' · ')} m · p<sub>zul</sub> = ${r.panel.pzul} kN/m²`, `tie levels ${r.gurts.map((y) => fm(y)).join(' · ')} m · p<sub>lim</sub> = ${r.panel.pzul} kN/m²`) });
  if (r.gurtAuto) rows.push({ name: L('Gurte', 'Walers'), value: `${r.gurts.map((y) => f(y)).join(' · ')} m`, sub: L('über der Unterkante, automatisch gelegt', 'above the base, placed automatically') });
  if (r.ties && r.ties.column) {
    const t = r.ties;
    const sub = L(`4 je Gurt, aussen · Z<sub>max</sub> = ${f(t.governing.Z)} kN · ${f(t.F, t.F % 1 ? 1 : 0)} kN je Anker`, `4 per waler, outside · Z<sub>max</sub> = ${f(t.governing.Z)} kN · ${f(t.F, t.F % 1 ? 1 : 0)} kN per tie`);
    put({ label: L('Anker', 'Ties'), value: `${r.tieCount}`, unit: L('Stück', 'pcs'), sub }, { name: L('Anker', 'Ties'), value: `${r.tieCount} ${L('Stück', 'pcs')}`, sub });
  } else if (r.ties) {
    const t = r.ties;
    const row = r.tieRow;
    const capText = r.back ? L(`${f(t.F, t.F % 1 ? 1 : 0)} kN je Anker (${r.back.governs === 'base' ? 'Dübel' : 'Stab'})`, `${f(t.F, t.F % 1 ? 1 : 0)} kN per tie (${r.back.governs === 'base' ? 'anchor' : 'rod'})`) : L(`${f(t.F, t.F % 1 ? 1 : 0)} kN je Anker`, `${f(t.F, t.F % 1 ? 1 : 0)} kN per tie`);
    // liegende Lagen mit eigenem Abstand: „a / a_L“; bei gleichem Abstand (Framax) ein Wert, erf. aus allen Lagen
    const lyOwnA = t.lying && Math.abs(t.lying.a - t.a) > 1e-9;
    const aTxt = lyOwnA ? `${f(t.a)} / ${f(t.lying.a)}` : f(t.a);
    // erf. abgerundet, nie aufgerundet (Rechenrunde 24.12.: a_erf = 1.3451 m stand als „erf. 1.35 m“ neben a = 1.35 m
    // mit 101 % ✕)
    const fDown = (v) => (Number.isFinite(v) ? f(Math.floor(v * 100 + 1e-9) / 100) : f(v));
    // auf die Wandlänge begrenzter Abstand (capSpacing): überall derselbe Wert aus dem Anker und „begrenzt auf L“
    const capTxt = t.capped ? L(`, begrenzt auf L = ${f(r.length)} m`, `, limited to L = ${f(r.length)} m`) : '';
    // begrenzt (a = L weit unter a_erf): derselbe Text wie in Meldung und Lösungsweg (reqText)
    const reqTxt = t.capped ? reqText(t.aReq) : lyOwnA ? `${fDown(t.aReq)} / ${fDown(t.lying.aReq)}` : fDown(t.lying ? Math.min(t.aReq, t.lying.aReq) : t.aReq);
    if (row.element) {
      // Gurt je Element: Ankerstellen aus dem Riegel, Ankerkraft aus seiner grössten Lagerkraft je kN/m
      const we = r.walerElement;
      const label = L('Gurt je Element', 'Waler per panel');
      const sub = L(`${we.n} Anker · Einflussbreite a = ${f(t.a, 3)} m · `, `${we.n} ties · tributary width a = ${f(t.a, 3)} m · `) + capText;
      put({ sym: 'ℓ', label, value: f(we.len), unit: 'm', sub }, { name: label, value: `ℓ = ${f(we.len)} m`, sub });
    } else {
      const label = r.back ? L('Ankerabstand (Rückverankerung)', 'Tie spacing (back-anchoring)') : L('Ankerabstand', 'Tie spacing');
      const sub = (t.byWaler && t.byWaler.a !== null ? L(`Anker erf. ${reqTxt} m${capTxt}, ${byWalerText(t.byWaler).names} → ${f(t.a)} m · `, `tie req. ${reqTxt} m${capTxt}, ${byWalerText(t.byWaler).names} → ${f(t.a)} m · `) : L(`erf. ${reqTxt} m${capTxt} · `, `req. ${reqTxt} m${capTxt} · `)) + capText;
      put({ sym: 'a', label, value: aTxt, unit: 'm', sub }, { name: label, value: `a = ${aTxt} m`, sub });
    }
    const ly = r.lyingRow;
    if (row.element) {
      const last = row.last;
      rows.push({ name: L('Ankerstellen', 'Tie positions'), value: `${row.n} ${L('je Gurt', 'per waler')} · ${r.tieCount} ${L('Stück', 'pcs')}`, sub: L(`${row.nE} Riegel${last ? `, der letzte als Ausgleich ℓ = ${f(last.len)} m mit ${last.n} Anker${last.n > 1 ? 'n' : ''}` : ''}`, `${row.nE} walers${last ? `, the last as filler ℓ = ${f(last.len)} m with ${last.n} tie${last.n > 1 ? 's' : ''}` : ''}`) });
    } else rows.push({ name: L('Ankerstellen', 'Tie positions'), value: `${row.n}${ly ? ` / ${ly.n}` : ''} ${r.panel ? L('je Ankerlage', 'per tie level') : L('je Gurt', 'per waler')} · ${r.tieCount} ${L('Stück', 'pcs')}`, sub: row.inner ? L(`im Element bei x = ${row.xa.map((x) => fm(x)).join(' / ')} m, zwei je Element (w = ${f(row.w)} m)`, `in the panel at x = ${row.xa.map((x) => fm(x)).join(' / ')} m, two per panel (w = ${f(row.w)} m)`) : row.panel ? L(`in jedem Elementstoss (w = ${f(row.w)} m) und an den Enden${ly ? `; liegend ${ly.n}: zwei je Element (ℓ = ${f(ly.len)} m)` : ''}`, `at every panel joint (w = ${f(row.w)} m) and at the ends${ly ? `; horizontal ${ly.n}: two per panel (ℓ = ${f(ly.len)} m)` : ''}`) : row.n > 1 ? L(`s = ${fm(row.s)} m · Rand r = ${fm(row.r)} m`, `s = ${fm(row.s)} m · edge r = ${fm(row.r)} m`) : L(`in der Mitte, r = ${fm(row.r)} m`, `in the middle, r = ${fm(row.r)} m`) });
  }
  if (r.brace) {
    const b = r.brace;
    const row = r.braceRow;
    const fa = `F<sub>A</sub> = ${f(b.per.FA)} kN (${f(b.anchor.phi, 0)}°)`;
    const name = b.frame ? nm(b.frame.name) : L('Stützbock', 'Brace frame');
    const sub = L(`je Bock: S = ${f(b.per.S)} kN, Anker ${fa}`, `per frame: S = ${f(b.per.S)} kN, anchor ${fa}`);
    put({ sym: 'e', label: L('Bockabstand', 'Frame spacing'), value: f(b.e), unit: 'm', sub: `${name} · ${sub}` }, { name, value: `e = ${f(b.e)} m`, sub });
    rows.push({ name: L('Bockstellen', 'Frame positions'), value: `${row.n} ${L('Böcke', 'frames')}`, sub: row.n > 1 ? L(`s = ${fm(row.s)} m · Rand r = ${fm(row.r)} m`, `s = ${fm(row.s)} m · edge r = ${fm(row.r)} m`) : L(`in der Mitte, r = ${fm(row.r)} m`, `in the middle, r = ${fm(row.r)} m`) });
  }
  const systemPanel = panel(L('System', 'System'), { main, rows });

  const { checks, caution } = pressureChecks(model, r);
  return resultHtml({ checks, head: { warnings: warnCount(model, all, msgs), caution }, panels: [pressurePanel, forcePanel, systemPanel] });
}

// Fusslager am Schalungsfuss (formwork.js, out.foot): eine Zeile für Kopf („!“) und Meldung am Feld. low: Spiegel
// tief (Resultierende unter dem untersten tragenden Gurt); sonst liegt es an der Lage der Gurte.
export const footForce = (R) => `${f(R).replace(/^-/, '−')} kN/m`;
export function footText(r, liquid, auto = false) {
  const F = footForce(r.foot.R);
  const inward = r.foot.R < 0 ? L(liquid ? ' (der Fuss will zur Flüssigkeit hin)' : ' (der Fuss will zum Beton hin)', liquid ? ' (the foot wants to move towards the liquid)' : ' (the foot wants to move towards the concrete)') : '';
  const lead = r.foot.low
    ? L(liquid ? 'Flüssigkeitsspiegel tief' : 'Betonspiegel tief', liquid ? 'Liquid surface low' : 'Concrete surface low')
    : L('Ohne Fusslager nicht tragfähig', 'Not stable without a foot support');
  // low: Es liegt am Spiegel (voll gefüllt trägt die Schalung an den Gurten). Sonst liegt es an den Gurten: Rat dazu
  const advice = L('Anschluss, Kicker oder Fussanker prüfen', 'check the connection, kicker or foot anchor');
  // Hülle aus „Fuss fest“ und „Fuss nachgiebig“ (formwork.js): F ist die Fusskraft mit dem grösseren Betrag
  const two = r.foot.soft && !r.foot.same ? L(' (fest und nachgiebig, je Grösse der ungünstigere Fall)', ' (rigid and yielding, for each quantity the more unfavourable case)') : '';
  // Lage der Gurte ist die Ursache (Rechenrunde 24.12. (11)): ✕ – die Zahlen mit Fusslager sind nur Information
  if (!r.foot.low) return L(`${lead}: Die Gurte tragen die Schalung auch voll gefüllt nicht allein. ${footAdvice(r, auto)}. Zur Information gerechnet mit Fusslager am Schalungsfuss${two}; Fusskraft F = ${F}${inward} nicht nachgewiesen`, `${lead}: the walers do not carry the formwork alone, also when filled to the top. ${footAdvice(r, auto)}. For information calculated with a support at the formwork foot${two}; foot force F = ${F}${inward} not checked`);
  return L(`${lead}: Rechnung mit Fusslager am Schalungsfuss${two}; Fusskraft F = ${F}${inward} nicht nachgewiesen (${advice})`, `${lead}: calculated with a support at the formwork foot${two}; foot force F = ${F}${inward} not checked (${advice})`);
}
// Fusslager wegen der Lage der Gurte (foot.low = false): up – die Resultierende liegt über dem obersten Gurt
// (Fusskraft im nachgiebigen Fall zum Beton hin), sonst unter dem untersten. Rat und Gurt, an dem es liegt.
export const footUp = (r) => (r.foot.soft ? r.foot.soft.R : r.foot.R) < 0;
// auto: Gurte „automatisch“ – der Rat nennt die Eingabe, die ihn umsetzt (u bzw. o; Änderungsprüfung 7, Fund 1: die
// Gurtzahl zu ändern half in keinem von 239 Fällen, u bzw. o kleiner in allen)
export const footAdvice = (r, auto = false) => (footUp(r)
  ? (auto
    ? L('Obersten Gurt höher setzen (Abstand o von der Oberkante kleiner wählen) oder Fussanker/Anschluss nachweisen', 'Move the top waler up (choose a smaller distance o below the top) or verify the foot anchor/connection')
    : L('Obersten Gurt höher setzen oder Fussanker/Anschluss nachweisen', 'Move the top waler up or verify the foot anchor/connection'))
  : (auto
    ? L('Untersten Gurt tiefer setzen (Abstand u von der Unterkante kleiner wählen) oder Fussanker/Anschluss nachweisen', 'Lower the bottom waler (choose a smaller distance u above the base) or verify the foot anchor/connection')
    : L('Untersten Gurt tiefer setzen oder Fussanker/Anschluss nachweisen', 'Lower the bottom waler or verify the foot anchor/connection')));
export const footGurt = (r) => (footUp(r) ? r.reactions[r.reactions.length - 1] : r.reactions[0]);

// Nachweise des Schalungsdrucks: { checks, caution }. Je Nachweis { title, eta, state, govern } wie in der Karte, dazu
// part: Platz bzw. feste Zeile in fixit.js, zu der er gehört (ohne: kein Teil, das der Knopf tauscht), help: was hilft.
// caution: Zeile, die ein ✓ zu „!“ macht.
function pressureChecks(model, r) {
  const checks = [];
  const add = (title, eta, govern = '', more = {}) => checks.push({ title, eta, state: eta > 1 + 1e-9 ? 'bad' : 'good', govern, ...more });
  const lvl = (name) => L(`${r.panel ? 'Ankerlage' : 'Gurt'} ${name}`, `${r.panel ? 'tie level' : 'waler'} ${name}`);
  const panelTitle = () => L(`Rahmenschalung ${nm(r.panel.name)} (σ<sub>max</sub> ≤ p<sub>zul</sub>)`, `Panel formwork ${nm(r.panel.name)} (σ<sub>max</sub> ≤ p<sub>lim</sub>)`);
  if (r.panel) add(panelTitle(), r.panel.eta, '', { part: 'panel' });
  if (r.ties) {
    const t = r.ties;
    const g = t.rows.reduce((q, x) => (x.eta > q.eta ? x : q)).name;
    add(r.back ? L('Rückverankerung', 'Back-anchoring') : L('Anker', 'Ties'), t.etaMax, lvl(g), { part: 'tie', help: r.panel || t.column ? L('stärkeren Anker wählen', 'choose a stronger tie') : L('Ankerabstand verkleinern oder „berechnen“ wählen', 'reduce the tie spacing or choose “calculate”') });
    // Anker als reine Zuglager (Rechenrunde 24.12. (5)): Ein Gurt, der Druck bekäme, fällt aus – gerechnet ist ohne
    // ihn, kein ✕ (wall-din mit Gurten 0.2 / 0.45 / 2.0 / 3.3 m: A fällt aus, vorher ✕ „Anker auf Druck“ mit
    // A = −18.42 kN/m). ✕ nur, wenn ohne die Druckanker zu wenige Lager bleiben (pushed: die Lagen mit Druck).
    // Fusslager wegen der Lage der Gurte (Rechenrunde 24.12. (11)): Die ganze Schalung hängt, auch voll gefüllt, an
    // einer nicht nachgewiesenen Fusskraft – ✕ wie vor dem Fusslager (dort scheiterten Träger und Ebenheit am Kragarm
    // unter dem untersten Gurt). Spiegel tief (foot.low) bleibt „!“.
    if (r.foot && !r.foot.low) checks.push({ title: L('Ohne Fusslager nicht tragfähig', 'Not stable without a foot support'), eta: NaN, state: 'bad', verdict: L('✕ nicht tragfähig', '✕ not stable'), bar: false, govern: lvl(footGurt(r).name), help: footAdvice(r, model.system.gurtMode === 'auto').replace(/^./, (c) => c.toLowerCase()) });
    if (r.pushed && r.pushed.length) checks.push({ title: L('System ohne Druckanker nicht tragfähig', 'System not stable without ties in compression'), eta: NaN, state: 'bad', verdict: L('✕ nicht tragfähig', '✕ not stable'), bar: false, govern: r.pushed.map((x) => lvl(x.name)).join(', '), help: L('Gurte anders verteilen', 'rearrange the walers') });
  }
  if (r.panelWaler) {
    const pw = r.panelWaler;
    const name = pw.maker || !(pw.n > 1) ? pw.profile : `${pw.n} × ${pw.profile}`;
    add(L(`Riegel ${name}`, `Waler ${name}`), Math.max(pw.etaM, pw.etaV, pw.etaVM), '', { part: 'waler' });
  }
  if (r.brace && r.brace.limit) add(L('Stützbock in den Grenzen des Herstellers', 'Brace frame within the manufacturer’s limits'), r.brace.limit.eta, r.brace.limit.parts.length > 1 ? (r.brace.limit.parts[0].eta >= r.brace.limit.parts[1].eta ? L('Frischbetondruck', 'fresh concrete pressure') : L('Bockabstand', 'frame spacing')) : '', { part: 'frame' });
  if (r.brace) add(r.brace.cap ? L(`Anker des Stützbocks (${r.brace.count} × ${f(r.brace.cap.F, 1)} kN)`, `Brace anchor (${r.brace.count} × ${f(r.brace.cap.F, 1)} kN)`) : L('Anker des Stützbocks', 'Brace anchor'), r.brace.eta, '', { part: 'slab', help: L('Bockabstand verkleinern oder „berechnen“ wählen', 'reduce the frame spacing or choose “calculate”') });
  if (r.members) {
    const m = r.members;
    add(L('Schalhaut', 'Sheathing'), Math.max(m.sheet.etaM, m.sheet.etaV || 0), '', { part: 'sheet' });
    if (m.beam.ok) add(L('Träger', 'Beam'), Math.max(m.beam.etaM, m.beam.etaV), '', { part: 'beam' });
    add(L('Gurt', 'Waler'), Math.max(m.waler.etaM, m.waler.etaV, m.waler.etaVM), '', { part: 'waler' });
    add(L('Ebenheit (Σ w)', 'Flatness (Σ w)'), m.flatness.eta, '', { part: 'waler' });
  }
  // „!“ statt ✓: ausserhalb des Gültigkeitsbereichs von DIN 18218 weitergerechnet (H > 10 m, t_E > 20 h; RA1) oder
  // ein tragendes Teil ist nicht nachgewiesen bzw. zeigt „prüfen“ (Rechenrunde 24.12., L-2: vorher „✓ Alle …
  // erfüllt“ neben „nicht nachgewiesen“)
  const why = [];
  const scope = r.warnings.filter((w) => w.key === 'hMax' || w.key === 'tEAbove');
  if (scope.length) why.push(L(`Ausserhalb des Gültigkeitsbereichs von DIN 18218 (${scope.map((w) => (w.key === 'hMax' ? 'H &gt; 10 m' : 't<sub>E</sub> &gt; 20 h')).join(', ')}) – siehe Warnung`, `Outside the scope of DIN 18218 (${scope.map((w) => (w.key === 'hMax' ? 'H &gt; 10 m' : 't<sub>E</sub> &gt; 20 h')).join(', ')}) – see warning`));
  // Rahmenschalung mit rechnerisch negativer Ankerlage (Entscheid 24.12.): kein ✕, aber „!“ – es gelten Ankeranordnung
  // und zulässiger Frischbetondruck des Herstellers, das Balkenmodell über die Ankerlagen ist hier zu grob
  if (r.coarse && r.coarse.length) why.push(L(`${r.coarse.map((x) => lvl(x.name)).join(', ')}: rechnerisch negative Kraft – Rechnung als Durchlaufträger hier zu grob, es gelten Ankeranordnung und zulässiger Frischbetondruck des Herstellers (siehe Warnung)`, `${r.coarse.map((x) => lvl(x.name)).join(', ')}: negative force in the calculation – the continuous-beam model is too coarse here, the manufacturer’s tie layout and permissible fresh concrete pressure apply (see warning)`));
  // Fusslager (Rechenrunde 24.12. (6)): System trägt nur mit dem Schalungsfuss – die Fusskraft ist nicht nachgewiesen
  if (r.foot) why.push(footText(r, model.pressure.method === 'liquid', model.system.gurtMode === 'auto'));
  const open = unproven(r);
  if (open.length) why.push(`${L('Nicht nachgewiesen', 'Not checked')}: ${open.join(' · ')}`);
  return { checks, caution: why.join('<br>') };
}

// Tragende Teile ohne Nachweis (Kopf „!“): Stützbock ohne Belastungstabelle (eigener Bock, Katalogbock ohne Tabelle)
// oder ausserhalb der Tabelle, Pfosten über dem Strebenanschluss, Schalhaut ohne Schubwert
function unproven(r) {
  const out = [];
  const b = r.brace;
  // wie die Zeile „prüfen“ des Stützbocks in partsResults
  const over = !!b && !!b.limit && b.limit.eta > 1 + 1e-9;
  if (b && !over && (!b.frame || !b.emax)) out.push(b.frame ? L('Stützbock (keine Belastungstabelle hinterlegt)', 'brace frame (no load table stored)') : L('eigener Stützbock (Strebe, Pfosten, Anschlüsse)', 'own brace frame (strut, post, connections)'));
  else if (b && !over && ((b.pmax && r.pressure.sigma > b.pmax + 1e-9) || b.outside || (b.emax && b.mode === 'given' && b.e > b.emax + 1e-9))) out.push(L('Stützbock (ausserhalb der Belastungstabelle)', 'brace frame (outside the load table)'));
  if (b && !b.frame && b.above && b.above.length) out.push(L('Pfosten über dem Strebenanschluss (Biegung)', 'post above the strut connection (bending)'));
  if (r.members && r.members.sheet.etaV === null) out.push(L('Schub der Schalhaut (kein Schubwert)', 'shear of the sheathing (no shear value)'));
  return out;
}

// Gesamturteil wie im Kopf der Karte, ohne HTML: { tone: 'good' | 'tight' | 'warn' | 'bad', total, bad: [{ title, part,
// help }], caution }. fixit.js meldet damit Erfolg nur, wenn auch das Urteil nicht ✕ ist (Rechenrunde 24.12., K2).
export function verdict(model, all) {
  // Klartext für den Toast (textContent): die Formel in Klammern hinter dem Titel fällt weg („Grundbruch“ statt
  // „Grundbruch (F ≥ F_erf)“), übrige Indizes ohne Unterstrich, Zeichen statt &gt; (Änderungsprüfung 24.12., Fund 4)
  const plain = (s) => String(s).replace(/\s*\([^()]*<sub>[^()]*\)/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const { checks, caution } = all.trench ? trenchChecks(model, all.trench) : all.fw ? pressureChecks(model, all.fw) : { checks: [], caution: '' };
  const v = verdictOf(checks);
  const tone = caution && v.tone !== 'bad' ? 'warn' : v.tone;
  // Vorsicht-Zeile: der Grund in Klammern bleibt stehen („(tE > 20 h)“), nur die Auszeichnung fällt weg
  // (Änderungsprüfung 2, Fund 5: plain strich „(H > 10 m, t_E > 20 h)“ ganz)
  const text = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return { tone, total: v.total, bad: v.bad.map((c) => ({ title: plain(c.title), govern: plain(c.govern || ''), part: c.part || null, help: c.help || '' })), caution: text(caution.replace(/<br>/g, '; ')) };
}

// Ergebnis je Zeile der Schalungsteile unter der Skizze: { schlüssel: HTML } mit Ausnutzung und dem massgebenden
// Wert (Abstand, Anzahl). Ohne Rechnung (Eingabefehler) bleibt die Spalte leer.
export function partsResults(model, all) {
  const out = {};
  const r = all && all.fw;
  if (!r) return out;
  const pill = (eta, sub) => {
    const state = eta > 1 + 1e-9 ? 'bad' : 'good';
    // über 1 nie als „100 %“ zeigen (rot, aber gerundet wie erfüllt)
    const pct = state === 'bad' ? Math.max(101, Math.round(eta * 100)) : Math.round(eta * 100);
    return `<span class="sch-pill ${state}">${pct} %</span>${sub ? `<span class="sch-part-sub">${sub}</span>` : ''}`;
  };
  const gov = (pairs) => pairs.reduce((g, p) => (p[1] > g[1] ? p : g));
  const m = r.members;
  if (m) {
    const sh = gov([[L('Biegung', 'bending'), m.sheet.etaM], [L('Schub', 'shear'), m.sheet.etaV || 0]]);
    out.sheet = pill(sh[1], `${sh[0]} · l = ${f(m.sheet.l)} m${m.sheet.etaV === null ? L(' · ohne Schubwert', ' · no shear value') : ''}`);
    if (m.beam.ok) {
      const bm = gov([[L('Biegung', 'bending'), m.beam.etaM], [L('Querkraft', 'shear'), m.beam.etaV]]);
      out.beam = pill(bm[1], `${bm[0]} · ${r.beamRow.n} ${r.column ? L('je Seite', 'per side') : L('Stück', 'pcs')}`);
    }
    const wl = gov([[L('Biegung', 'bending'), m.waler.etaM], [L('Schub', 'shear'), m.waler.etaV], [L('Vergleich', 'combined'), m.waler.etaVM]]);
    const mw = m.waler;
    if (mw.doka) out.waler = pill(mw.eta, `q<sub>k</sub>/q<sub>R,k</sub> · ${L('Riegel', 'waler')} ℓ = ${f(mw.len)} m · ${mw.layout}`);
    else if (mw.element) out.waler = pill(wl[1], `${wl[0]} · ${L('Riegel', 'waler')} ℓ = ${f(mw.len)} m, ${mw.ties} ${L('Anker', 'ties')}`);
    else out.waler = pill(wl[1], `${wl[0]} · ℓ = ${fm(mw.l)} m`);
    const mmw = (v) => f((v || 0) * 1000);
    out.flat = pill(m.flatness.eta, `Σ w = ${mmw(m.flatness.wSum)} mm`)
      + `<span class="sch-part-sub sch-wsum">${L('Schalhaut', 'sheathing')} ${mmw(m.sheet.w)} + ${L('Träger', 'beam')} ${mmw(m.beam.ok ? m.beam.wFlat : 0)}${m.beam.ok && mmw(m.beam.wFlat) !== mmw(m.beam.w) ? L(` (bis zum Spiegel; darüber ${mmw(m.beam.w)})`, ` (up to the surface; above it ${mmw(m.beam.w)})`) : ''} + ${m.waler.doka ? L('Gurt ohne Wert (Doka)', 'waler no value (Doka)') : `${L('Gurt', 'waler')} ${mmw(m.waler.w)}`}</span>`;
  }
  if (r.panelWaler) {
    // Rahmenschalung mit Stützböcken: Riegel über den Bockabstand
    const pw = r.panelWaler;
    const wl = gov([[L('Biegung', 'bending'), pw.etaM], [L('Schub', 'shear'), pw.etaV], [L('Vergleich', 'combined'), pw.etaVM]]);
    out.waler = pill(wl[1], `${wl[0]} · ℓ = ${fm(pw.l)} m · w = ${f(pw.w * 1000)} mm`);
  }
  if (r.panel) {
    const rel = r.panel.eta > 1 + 1e-9 ? '>' : '≤';
    out.panel = pill(r.panel.eta, L(`σ<sub>max</sub> = ${f(r.pressure.sigma)} ${rel} p<sub>zul</sub> = ${r.panel.pzul} kN/m²`, `σ<sub>max</sub> = ${f(r.pressure.sigma)} ${rel} p<sub>lim</sub> = ${r.panel.pzul} kN/m²`));
  }
  if (r.ties) {
    const t = r.ties;
    const aL = t.lying && Math.abs(t.lying.a - t.a) > 1e-9 ? L(` / liegend ${f(t.lying.a)}`, ` / horizontal ${f(t.lying.a)}`) : '';
    const sub = t.column ? L(`${r.tieCount} Stück, aussen an den Ecken`, `${r.tieCount} pcs, outside at the corners`) : L(`a = ${f(t.a)}${aL} m · ${r.tieCount} Stück`, `a = ${f(t.a)}${aL} m · ${r.tieCount} pcs`);
    out.tie = pill(t.etaMax, sub);
  }
  if (r.brace) {
    const b = r.brace;
    const fr = b.frame;
    const warn = fr && ((b.pmax && r.pressure.sigma > b.pmax + 1e-9) || b.outside || (b.emax && b.mode === 'given' && b.e > b.emax + 1e-9));
    const sub = `e = ${f(b.e)} m · ${r.braceRow.n} ${L('Böcke', 'frames')}`;
    // ohne frei zugängliche Belastungstabelle (oder eigener Bock): Abstand nur aus den Ankern, Bock selbst prüfen
    const noTable = !fr || !b.emax;
    out.frame = b.limit && b.limit.eta > 1 + 1e-9 ? pill(b.limit.eta, sub) : `<span class="sch-pill ${warn || noTable ? 'warn' : 'good'}">${warn || noTable ? L('prüfen', 'check') : L('Tabelle', 'table')}</span><span class="sch-part-sub">${sub}${noTable ? L(' · ohne Tabelle', ' · no table') : ''}</span>`;
    const n = b.count ? L(`${b.count} je Bock · ${b.count * r.braceRow.n} Stück`, `${b.count} per frame · ${b.count * r.braceRow.n} pcs`) : L(`${f(b.anchorF)} kN je Bock`, `${f(b.anchorF)} kN per frame`);
    out.slab = pill(b.eta, n);
  }
  return out;
}

// Länge mit 2 Stellen, mit 3 nur wenn nötig (Randabstand 0.685 m)
const fm = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? f(v, 2) : f(v, 3));

// Hinweise zum Gültigkeitsbereich: [{ kind: 'warn' | 'note', text }]
// Meldungen unter dem Ergebnis; negative Zahlen mit Minuszeichen statt Bindestrich (TA4/TB11)
export function messages(model, all) {
  return rawMessages(model, all).map((x) => ({ ...x, text: String(x.text).replace(/(^|[\s=(])-(?=\.?\d)/g, '$1−') }));
}

function rawMessages(model, all) {
  const out = [];
  if (all.trench) return trenchMessages(model, all.trench);
  if (all.buoy) {
    // γ_A < 1 und γ_G > 1 sind seit Prüfrunde 22.12. Eingabefehler (RA5, model.js)
    return out;
  }
  if (!all.fw) return out;
  for (const w of all.fw.warnings) {
    const v = (x, d = 2) => f(x, d);
    switch (w.key) {
      case 'vMax': out.push({ kind: 'note', text: L(`v = ${v(w.v)} m/h > 7 m/h: Die Gleichungen für F1–F4 gelten nur bis 7 m/h. Angesetzt ist der grösstmögliche Wert, der hydrostatische Druck γ·H = ${v(w.hydro)} kN/m². Langsamer betonieren senkt den Druck.`, `v = ${v(w.v)} m/h > 7 m/h: the equations for F1–F4 apply only up to 7 m/h. The largest possible value is used, the hydrostatic pressure γ·H = ${v(w.hydro)} kN/m². Pouring more slowly lowers the pressure.`) }); break;
      case 'hMax': out.push({ kind: 'warn', path: 'pressure.H', text: L(`H = ${v(w.H)} m > 10 m: Die Werte für F1–F4 gelten bis 10 m Höhe. In Abschnitten betonieren oder voll hydrostatisch rechnen.`, `H = ${v(w.H)} m > 10 m: the values for F1–F4 apply up to 10 m height. Pour in sections or calculate fully hydrostatic.`) }); break;
      case 'tEBelow': out.push({ kind: 'note', text: L(`t_E = ${v(w.tE, 1)} h < 5 h: gerechnet mit K₁ für 5 h (sichere Seite).`, `t_E = ${v(w.tE, 1)} h < 5 h: K₁ for 5 h used (safe side).`) }); break;
      case 'tEAbove': out.push({ kind: 'warn', path: 'pressure.din.tE', text: L(`t_E = ${v(w.tE, 1)} h > 20 h: Die Formel für K₁ gilt bis 20 h (hier verlängert). Erstarrungsende beim Betonhersteller erfragen; im Zweifel voll hydrostatisch rechnen.`, `t_E = ${v(w.tE, 1)} h > 20 h: the K₁ formula applies up to 20 h (extended here). Ask the concrete supplier for the final setting time; if in doubt, calculate fully hydrostatic.`) }); break;
      case 'wander': out.push({ kind: 'note', text: L(`h_E = ${v(w.hE)} m < H: Der Beton erstarrt unten, bevor oben fertig betoniert ist – gerechnet mit der Umhüllenden.`, `h_E = ${v(w.hE)} m < H: the concrete sets at the bottom before placing ends at the top – envelope used.`) }); break;
      case 'tempCap': out.push({ kind: 'note', text: L(`Temperatur-Abschlag auf 30 % begrenzt: ΔT = ${v(w.dT, 1)} K ergäbe 3 % · ${v(w.dT, 1)} = ${v(3 * w.dT, 0)} %.`, `Temperature reduction limited to 30 %: ΔT = ${v(w.dT, 1)} K would give 3 % · ${v(w.dT, 1)} = ${v(3 * w.dT, 0)} %.`) }); break;
      // über 30 °C: K für 30 °C – wärmerer Beton steift schneller an, das liegt auf der sicheren Seite (RA2); unter 5 °C
      // ist die Eingabe seit Prüfrunde 22.12. ein Fehler (Einbau nach DIN 1045-3 mindestens +5 °C)
      case 'esTemp': out.push(w.temp > 30
        ? { kind: 'note', text: L(`Betontemperatur ${v(w.temp, 1)} °C über der Tabelle (5 … 30 °C): K für 30 °C verwendet (sichere Seite, wärmerer Beton steift schneller an).`, `Concrete temperature ${v(w.temp, 1)} °C above the table (5 … 30 °C): K for 30 °C used (safe side, warmer concrete stiffens faster).`) }
        : { kind: 'warn', path: 'pressure.es.temp', text: L(`Betontemperatur ${v(w.temp, 1)} °C unter der Tabelle (5 … 30 °C): Randwert verwendet, der Druck kann grösser sein.`, `Concrete temperature ${v(w.temp, 1)} °C below the table (5 … 30 °C): edge value used, the pressure may be higher.`) }); break;
      case 'capped': out.push({ kind: 'note', text: L(`Der Rechenwert ${v(w.raw)} kN/m² liegt über dem hydrostatischen Druck γ·H = ${v(w.hydro)} kN/m²: Es gilt γ·H.${w.outside ? ' Damit liegt die Rechnung auch ausserhalb des Gültigkeitsbereichs von DIN 18218 (H > 10 m bzw. t_E > 20 h) auf der sicheren Seite.' : ''}`, `The computed value ${v(w.raw)} kN/m² exceeds the hydrostatic pressure γ·H = ${v(w.hydro)} kN/m²: γ·H governs.${w.outside ? ' So the calculation is on the safe side even outside the scope of DIN 18218 (H > 10 m or t_E > 20 h).' : ''}`) }); break;
      case 'negativeReaction': {
        // Rahmenschalung mit Stützböcken (keine Anker): Riegel über dem Betonspiegel bekommt rechnerisch nur einen
        // kleinen Zug zur Wand – Hinweis
        const neg = all.fw.reactions.filter((q) => q.R < -1e-9);
        if (all.fw.panel && !all.fw.ties && neg.every((q) => q.s > all.fw.H - 1e-9)) {
          if (all.fw.brace) out.push({ kind: 'note', text: L(`Riegel ${neg.map((q) => q.name).join(', ')} liegt über dem Betonspiegel und bekommt rechnerisch einen kleinen Zug zur Wand (${neg.map((q) => f(q.R)).join(', ')} kN/m). Riegel und Anschluss am Bock trotzdem einbauen; Kippmoment und Bockkräfte gelten.`, `Waler ${neg.map((q) => q.name).join(', ')} lies above the concrete surface and gets a small pull towards the wall in the calculation (${neg.map((q) => f(q.R)).join(', ')} kN/m). Install the waler and its connection to the frame anyway; overturning moment and frame forces apply.`) });
          else out.push({ kind: 'note', text: L(`Ankerlage ${neg.map((q) => q.name).join(', ')} liegt über dem Betonspiegel und bekommt rechnerisch kaum Last (${neg.map((q) => f(q.R)).join(', ')} kN/m). Anker trotzdem einbauen; die übrigen Ankerkräfte gelten.`, `Tie level ${neg.map((q) => q.name).join(', ')} lies above the concrete surface and gets hardly any load in the calculation (${neg.map((q) => f(q.R)).join(', ')} kN/m). Install the ties anyway; the other tie forces apply.`) });
          break;
        }
        // Trägerschalung und Stütze: nur wenn das System ohne Druckanker nicht trägt (pushed) → Meldung am Feld (rot
        // über fieldMarks), Nachweiszeile ✕; ausgefallene Anker meldet 'droppedTies'
        const pushed = all.fw.pushed || [];
        const coarse = all.fw.coarse || [];
        // Lage mit Ankern und Kraft um null (formwork.js pushLimit, weder pushed noch coarse): kein Druck im Anker, nur
        // Hinweis – je Lage genau eine Aussage, „kaum Last“ nie neben einem deutlich negativen Wert, wo auch immer die
        // Lage liegt (Änderungsprüfung 2, Funde 1 bis 3). Mehrere Lagen: Mehrzahl.
        const hard = [...pushed, ...coarse].map((q) => q.name);
        const slight = all.fw.ties ? neg.filter((q) => !hard.includes(q.name)) : [];
        if (slight.length) {
          const surface = model.pressure.method === 'liquid' ? model.pressure.liquid.level : all.fw.H;
          const over = slight.every((q) => q.s > surface + 1e-9);
          const many = slight.length > 1;
          const list = slight.map((q) => `${q.name} (${f(q.R).replace('-', '−')} kN/m)`).join(', ');
          const what = all.fw.panel ? (many ? L('Ankerlagen', 'Tie levels') : L('Ankerlage', 'Tie level')) : (many ? L('Gurte', 'Walers') : L('Gurt', 'Waler'));
          const top = model.pressure.method === 'liquid' ? L('Flüssigkeitsspiegel', 'liquid surface') : L('Betonspiegel', 'concrete surface');
          out.push({ kind: 'note', text: over
            ? L(`${what} ${list} ${many ? 'liegen' : 'liegt'} über dem ${top} und ${many ? 'bekommen' : 'bekommt'} rechnerisch kaum Last. Anker trotzdem einbauen; die übrigen Ankerkräfte gelten.`, `${what} ${list} ${many ? 'lie' : 'lies'} above the ${top} and ${many ? 'get' : 'gets'} hardly any load in the calculation. Install the ties anyway; the other tie forces apply.`)
            : L(`${what} ${list} ${many ? 'bekommen' : 'bekommt'} rechnerisch kaum Last (Kraft um null): Das zählt nicht als Druck im Anker. Anker trotzdem einbauen; die übrigen Ankerkräfte gelten.`, `${what} ${list} ${many ? 'get' : 'gets'} hardly any load in the calculation (force around zero): this does not count as compression in the tie. Install the ties anyway; the other tie forces apply.`) });
          if (!hard.length) break;
        }
        if (pushed.length) {
          const list = pushed.map((q) => `${q.name} (${f(q.R).replace('-', '−')} kN/m)`).join(', ');
          const idx = model.system.gurts.findIndex((y) => Math.abs(y - pushed[0].s) < 1e-6);
          const path = all.fw.panel ? 'system.panel.stack' : model.system.gurtMode === 'auto' ? 'system.auto.n' : idx >= 0 ? `system.gurts.${idx}` : '';
          const many = pushed.length > 1;
          const to = model.pressure.method === 'liquid' ? L('zur Flüssigkeit', 'liquid') : L('zum Beton', 'concrete');
          out.push({ kind: 'warn', path, text: L(
            `System ohne Druckanker nicht tragfähig: ${many ? 'Die Gurte' : 'Gurt'} ${list} ${many ? 'ziehen' : 'zieht'} die Schalung ${to} hin (Druck im Anker), ein Anker nimmt aber nur Zug auf – und ohne ${many ? 'diese Gurte' : 'diesen Gurt'} bleiben zu wenige Lager für den Träger. Die Werte sind mit Druck im Anker gerechnet und gelten so nicht. Gurte anders verteilen.`,
            `System not stable without ties in compression: ${many ? 'walers' : 'waler'} ${list} ${many ? 'pull' : 'pulls'} the formwork towards the ${to} (compression in the tie), but a tie takes tension only – and without ${many ? 'these walers' : 'this waler'} too few supports remain for the beam. The values are calculated with compression in the tie and do not hold as they stand. Rearrange the walers.`) });
          break;
        }
        // Einzahl nur bei einer Lage (Änderungsprüfung 3, Fund 3)
        const hardN = all.fw.panel ? (coarse.length || neg.length) : neg.length;
        const negList = neg.map((q) => `${q.name} (${f(q.R).replace('-', '−')} kN/m)`).join(', ');
        out.push({ kind: 'warn', text: all.fw.panel
          ? (hardN > 1
            ? L('Mehrere Ankerlagen bekommen rechnerisch eine negative Kraft: Die Rechnung als Durchlaufträger über die Ankerlagen ist hier zu grob. Aufbau und Ankerung nach der Unterlage des Herstellers prüfen.', 'Several tie levels get a negative force in the calculation: the continuous-beam model over the tie levels is too coarse here. Check the arrangement and tie layout in the manufacturer’s document.')
            : L('Eine Ankerlage bekommt rechnerisch eine negative Kraft: Die Rechnung als Durchlaufträger über die Ankerlagen ist hier zu grob. Aufbau und Ankerung nach der Unterlage des Herstellers prüfen.', 'A tie level gets a negative force in the calculation: the continuous-beam model over the tie levels is too coarse here. Check the arrangement and tie layout in the manufacturer’s document.'))
          : (hardN > 1
            ? L(`Lagerkräfte negativ an den Gurten ${negList}: Die Gurte ziehen die Schalung ${model.pressure.method === 'liquid' ? 'zur Flüssigkeit' : 'zum Beton'} hin. Gurte anders verteilen.`, `Negative reactions at walers ${negList}: the walers pull the formwork towards the ${model.pressure.method === 'liquid' ? 'liquid' : 'concrete'}. Rearrange the walers.`)
            : L(`Lagerkraft negativ an Gurt ${negList}: Der Gurt zieht die Schalung ${model.pressure.method === 'liquid' ? 'zur Flüssigkeit' : 'zum Beton'} hin. Gurte anders verteilen.`, `Negative reaction at waler ${negList}: the waler pulls the formwork towards the ${model.pressure.method === 'liquid' ? 'liquid' : 'concrete'}. Rearrange the walers.`)) });
        break;
      }
      case 'footSupport': {
        // Fusslager (Rechenrunde 24.12. (6)): Hinweis am Feld, das den Fall auslöst – Spiegel tief: Betonierhöhe bzw.
        // Füllhöhe; sonst der unterste Gurt. Orange, kein ✕; im Kopf „!“ (pressureChecks).
        const liquid = model.pressure.method === 'liquid';
        // Lage der Gurte: am untersten Gurt, bei Fusskraft zum Beton hin am obersten; die Marke wird rot (fieldMarks)
        const gi = all.fw.foot.low ? -1 : model.system.gurts.findIndex((y) => Math.abs(y - footGurt(all.fw).s) < 1e-6);
        // Gurte „automatisch“: am Abstand u des untersten bzw. o des obersten Gurts – die Eingabe, die es behebt
        const auto = model.system.gurtMode === 'auto' || gi < 0;
        const path = all.fw.foot.low ? (liquid ? 'pressure.liquid.level' : 'pressure.H') : auto ? (footUp(all.fw) ? 'system.auto.top' : 'system.auto.bottom') : `system.gurts.${gi}`;
        out.push({ kind: 'warn', path, text: `${footText(all.fw, liquid, model.system.gurtMode === 'auto')}. ${L('Ohne Fusslager trüge das System nicht: Ein Anker nimmt nur Zug auf, und ohne die Druckanker blieben zu wenige Lager. Gehalten ist der Schalungsfuss in Wirklichkeit am Anschluss (Kicker, Vorbetonage, Bodenplatte).', 'Without the foot support the system would not be stable: a tie takes tension only, and without the ties in compression too few supports would remain. In reality the formwork foot is held at the connection (kicker, earlier pour, base slab).')}${all.fw.foot.soft && !all.fw.foot.same ? L(` Wie steif der Fuss hält, ist nicht bekannt: Gerechnet sind die Grenzfälle „Fuss fest“ (der Fuss trägt mit) und „Fuss nachgiebig“ (der Träger dreht um Gurt ${all.fw.foot.soft.name}, die übrigen Anker werden schlaff); für Anker, Gurt, Träger und Ebenheit gilt je der ungünstigere.`, ` How stiff the foot is held is not known: the limit cases “rigid foot” (the foot carries part of the load) and “yielding foot” (the beam rotates about waler ${all.fw.foot.soft.name}, the other ties go slack) are calculated; for ties, waler, beam and flatness the more unfavourable one applies in each case.`) : ''}` });
        break;
      }
      case 'droppedTies': {
        // Anker als reine Zuglager (Rechenrunde 24.12. (5)): ausgefallene Gurte – Hinweis am Gurtfeld (orange, nicht
        // rot), kein ✕. soft: zählt in fixit.js nicht als „prüfen“ und nicht als neue Warnung.
        const d = all.fw.dropped;
        const many = d.length > 1;
        const idx = model.system.gurts.findIndex((y) => Math.abs(y - d[0].s) < 1e-6);
        const path = model.system.gurtMode === 'auto' ? 'system.auto.n' : idx >= 0 ? `system.gurts.${idx}` : '';
        const names = d.map((q) => q.name).join(', ');
        const vals = d.map((q) => dropValue(q.Rdrop)).join(', ');
        const nAct = all.fw.reactions.length - d.length;
        const rest = all.fw.foot ? (nAct > 1 ? 'das Fusslager und die übrigen Gurte' : 'das Fusslager und der übrige Gurt') : 'die übrigen Gurte';
        const restEn = all.fw.foot ? (nAct > 1 ? 'the foot support and the other walers carry' : 'the foot support and the other waler carry') : 'the other walers carry';
        out.push({ kind: 'warn', path, soft: true, text: many
          ? L(`Gurte ${names} fallen aus (würden Druck bekommen: ${vals} kN/m) – ohne diese Anker gerechnet. Ein Anker nimmt nur Zug auf; die Last tragen ${rest}. Anker trotzdem einbauen: Bei anderem Füllstand können sie Zug bekommen.`, `Walers ${names} drop out (would get compression: ${vals} kN/m) – calculated without these ties. A tie takes tension only; ${restEn} the load. Install the ties anyway: at another fill level they can get tension.`)
          : L(`Gurt ${names} fällt aus (würde Druck bekommen: ${vals} kN/m) – ohne diesen Anker gerechnet. Ein Anker nimmt nur Zug auf; die Last tragen ${rest}. Anker trotzdem einbauen: Bei anderem Füllstand kann er Zug bekommen.`, `Waler ${names} drops out (would get compression: ${vals} kN/m) – calculated without this tie. A tie takes tension only; ${restEn} the load. Install the ties anyway: at another fill level they can get tension.`) });
        break;
      }
      default: break;
    }
  }
  const pn = all.fw.panel;
  const rate = rateMethod(model.pressure.method);
  if (pn && pn.eta > 1 + 1e-9) out.push({ kind: 'warn', path: 'system.panel.type', text: L(`σ_max = ${f(all.fw.pressure.sigma)} kN/m² > p_zul = ${pn.pzul} kN/m²: Die Rahmenschalung ${nm(pn.name)} ist dafür nicht ausgelegt. ${slowerText(model.pressure.method)}${rate ? ', Konsistenz oder Abbinden ändern' : ''} oder eine Trägerschalung bemessen.`, `σ_max = ${f(all.fw.pressure.sigma)} kN/m² > p_lim = ${pn.pzul} kN/m²: the panel formwork ${nm(pn.name)} is not designed for it. ${slowerText(model.pressure.method)}${rate ? ', change consistency or setting,' : ''} or design a timber-beam formwork.`) });
  // Rahmenschalung: Abstand fest (Elementbreite) – zu schwacher Anker ist ein Fehler der Wahl, nicht des Abstands
  const tp = all.fw.ties;
  if (pn && tp && tp.etaMax > 1 + 1e-9) {
    const g = tp.rows.reduce((x, y) => (y.eta > x.eta ? y : x));
    const lyG = !!g.own;
    out.push({ kind: 'warn', path: 'system.tie.type', text: L(`Anker überlastet: Z = ${f(g.Z)} kN > ${f(tp.F)} kN in Ankerlage ${g.name} bei a = ${f(g.a)} m (${lyG ? 'liegendes Element, zwei Anker je Element' : 'Elementbreite'}). Stärkeren Ankerstab wählen, ${lowerFirst(slowerText(model.pressure.method))} oder schmalere Elemente nach der Unterlage.`, `Tie overloaded: Z = ${f(g.Z)} kN > ${f(tp.F)} kN at tie level ${g.name} with a = ${f(g.a)} m (${lyG ? 'horizontal panel, two ties per panel' : 'panel width'}). Choose a stronger tie rod, ${lowerFirst(slowerText(model.pressure.method))} or use narrower panels per the document.`) });
  }
  const tr = all.fw.tieRow;
  // Gurt mit dem wirklichen Abstand der beiden Stellen nachgewiesen (Spannweite a wäre länger als die Wand)
  const walerRaised = !!((all.fw.members && all.fw.members.waler && all.fw.members.waler.raised) || (all.fw.panelWaler && all.fw.panelWaler.raised));
  if (tr && tr.raised) out.push({ kind: 'note', text: L(`Wand kürzer als zwei Ankerabstände: je Gurt trotzdem zwei Anker (sonst dreht die Schalung um den einen), im Abstand ${fm(tr.s)} m. Die Anker sind mit a = ${f(all.fw.ties.a)} m gerechnet, das liegt auf der sicheren Seite${walerRaised ? `; der Gurt mit seiner wirklichen Spannweite l = ${fm(tr.s)} m` : ''}.`, `Wall shorter than two tie spacings: still two ties per waler (otherwise the formwork rotates about the single one), spaced ${fm(tr.s)} m. The ties are calculated with a = ${f(all.fw.ties.a)} m, which is on the safe side${walerRaised ? `; the waler with its actual span l = ${fm(tr.s)} m` : ''}.`) });
  // Abstand „rechnen“ durch Gurt bzw. Ebenheit verkleinert, oder kein Abstand ab 0.30 m reicht
  const byW = (all.fw.ties && all.fw.ties.byWaler) || (all.fw.brace && all.fw.brace.byWaler);
  if (byW) {
    const isTie = !!(all.fw.ties && all.fw.ties.byWaler);
    const t = byWalerText(byW);
    const sym = isTie ? 'a' : 'e';
    if (byW.a !== null) {
      out.push({ kind: 'note', path: isTie ? 'system.tie.spacingMode' : 'system.brace.spacingMode', text: isTie
        ? (all.fw.ties.capped
          ? L(`Ankerabstand auf a = ${f(byW.a)} m verkleinert, massgebend: ${t.names}. Der Anker allein erlaubte a = ${reqText(all.fw.ties.aReq)} m, begrenzt auf die Wandlänge L = ${f(all.fw.length)} m; dort lägen ${t.was}.`, `Tie spacing reduced to a = ${f(byW.a)} m, governed by the ${t.names}. The tie alone would allow a = ${reqText(all.fw.ties.aReq)} m, limited to the wall length L = ${f(all.fw.length)} m; there: ${t.was}.`)
          : L(`Ankerabstand auf a = ${f(byW.a)} m verkleinert, massgebend: ${t.names}. Der Anker allein erlaubte a = ${f(byW.a0)} m; dort lägen ${t.was}.`, `Tie spacing reduced to a = ${f(byW.a)} m, governed by the ${t.names}. The tie alone would allow a = ${f(byW.a0)} m; there: ${t.was}.`))
        : L(`Bockabstand auf e = ${f(byW.a)} m verkleinert, massgebend: ${t.names}. Anker und Tabelle allein erlaubten e = ${f(byW.a0)} m; dort lägen ${t.was}.`, `Frame spacing reduced to e = ${f(byW.a)} m, governed by the ${t.names}. Anchors and table alone would allow e = ${f(byW.a0)} m; there: ${t.was}.`) });
    } else {
      out.push({ kind: 'warn', path: 'members.waler.profile', text: L(`Kein ${isTie ? 'Ankerabstand' : 'Bockabstand'} ab ${sym} = ${f(byW.min)} m reicht für ${t.namesAcc} (bei ${sym} = ${f(byW.a0)} m: ${t.was}). Stärkeres oder doppeltes Profil wählen oder ${all.fw.panel ? 'einen Aufbau mit enger liegenden Ankerlagen' : 'die Gurte enger setzen'}.`, `No ${isTie ? 'tie' : 'frame'} spacing from ${sym} = ${f(byW.min)} m is enough for ${t.namesAcc} (at ${sym} = ${f(byW.a0)} m: ${t.was}). Choose a stronger or double section${all.fw.panel ? ', or a panel arrangement with closer tie levels' : ' or place the walers closer'}.`) });
    }
  }
  // Ebenheit, die kein kleinerer Abstand retten kann: Schalhaut und Träger allein schon über s_zul
  const mb = all.fw.members;
  // K1 (Rechenrunde 24.12.): γ_F unter 1.5 wirkt beim Katalogträger nicht (zulässige Werte des Herstellers) – orange am Feld.
  // soft: Der Hinweis hängt an Träger und γ_F, nicht am getauschten Teil – in fixit.js keine „neue Warnung“ (Fund 2)
  if (mb && mb.beam.gammaFloor) out.push({ kind: 'warn', path: 'members.gammaF', soft: true, text: L(`γ_F = ${f(model.members.gammaF)} wirkt beim Träger nicht unter ${f(mb.beam.gammaF, 1)}: Die zulässigen Werte des Herstellers (zul. M, zul. Q) sind mit γ_F = ${f(mb.beam.gammaF, 1)} ermittelt. Träger gerechnet mit γ_F = ${f(mb.beam.gammaF, 1)}; eigene Bemessungswerte rechnen mit dem eingegebenen γ_F.`, `γ_F = ${f(model.members.gammaF)} has no effect below ${f(mb.beam.gammaF, 1)} for the beam: the manufacturer’s permissible values (perm. M, perm. Q) are derived with γ_F = ${f(mb.beam.gammaF, 1)}. Beam calculated with γ_F = ${f(mb.beam.gammaF, 1)}; own design values use the γ_F entered.`) });
  // L-2: Schalhaut aus dem Katalog ohne Schubwert – Schub nicht nachgewiesen (Kopf „!“)
  if (mb && mb.sheet.etaV === null) out.push({ kind: 'note', path: 'members.sheet.type', text: L('Schalhaut ohne Schubwert in der Unterlage: Der Schub der Schalhaut ist nicht nachgewiesen. Schubfestigkeit beim Hersteller erfragen und als „eigene Werte“ eingeben.', 'Sheathing without a shear value in the document: shear of the sheathing is not checked. Ask the manufacturer for the shear strength and enter it under “own values”.') });
  // eigener Träger: EI / M_Rd liegt bei Schalungsträgern bei rund 25 … 90 m; ein Faktor 10 daneben ist meist ein
  // Einheitenfehler (RA10, Prüfrunde 22.12.)
  const bm = model.members.beam;
  if (mb && bm.type === 'custom' && bm.MRd > 0 && bm.EI > 0) {
    const q = bm.EI / bm.MRd;
    if (q < 15 || q > 200) out.push({ kind: 'warn', path: 'members.beam.EI', text: L(`Eigener Träger: EI / M_Rd = ${f(q, 0)} m liegt ausserhalb von 15 … 200 m (Schalungsträger etwa 25 … 90 m). Werte und Einheiten prüfen: M_Rd in kNm, EI in kNm².`, `Own beam: EI / M_Rd = ${f(q, 0)} m is outside 15 … 200 m (formwork beams about 25 … 90 m). Check values and units: M_Rd in kNm, EI in kNm².`) });
  }
  if (mb && mb.flatness.eta > 1 + 1e-9) {
    const rest = mb.sheet.w + (mb.beam.ok ? mb.beam.wFlat : 0);
    if (rest >= mb.flatness.limit - 1e-12) out.push({ kind: 'note', path: 'members.beam.spacing', text: L(`Ebenheit: Schalhaut und Träger biegen sich allein schon ${f(rest * 1000)} mm durch (zulässig ${f(mb.flatness.limit * 1000)} mm). Ein kleinerer ${all.fw.brace ? 'Bockabstand' : 'Ankerabstand'} hilft hier nicht: Träger enger oder steifer wählen oder die Gurte enger setzen.`, `Flatness: sheathing and beams alone already deflect ${f(rest * 1000)} mm (permissible ${f(mb.flatness.limit * 1000)} mm). A smaller ${all.fw.brace ? 'frame' : 'tie'} spacing does not help here: choose closer or stiffer beams or place the walers closer.`) });
  }
  const fr = all.fw.brace && all.fw.brace.frame;
  // Bock nur für Rahmenschalung (Doka AL) an einer Trägerschalung
  if (fr && fr.panelOnly && !all.fw.panel) out.push({ kind: 'warn', path: 'system.form', text: L(`${nm(fr.name)}: Der Hersteller sieht diesen Bock nur für Rahmenschalung vor. Unter der Skizze Schalungsart „Rahmenschalung“ wählen.`, `${nm(fr.name)}: the manufacturer intends this frame for panel formwork only. Choose formwork type “Panel formwork” below the sketch.`) });
  const pLim = all.fw.brace && all.fw.brace.pmax;
  // p_max hängt bei Böcken mit Belastungstabelle von H ab (RA3): dann die Höhe dazuschreiben
  const byH = fr && pLim && fr.pmax && pLim < fr.pmax - 1e-9;
  if (fr && pLim && all.fw.pressure.sigma > pLim + 1e-9) out.push({ kind: 'warn', path: 'system.brace.frame', text: byH
    ? L(`σ_max = ${f(all.fw.pressure.sigma)} kN/m² > ${pLim} kN/m²: Die Belastungstabelle des Herstellers führt den Bock bei H = ${f(all.fw.H)} m nur bis ${pLim} kN/m² (${fr.pmax} kN/m² gelten nur für kleinere Höhen). ${slowerText(model.pressure.method)}, einen anderen Bock wählen oder den Einsatz mit dem Hersteller klären.`, `σ_max = ${f(all.fw.pressure.sigma)} kN/m² > ${pLim} kN/m²: at H = ${f(all.fw.H)} m the manufacturer’s load table lists the frame up to ${pLim} kN/m² only (${fr.pmax} kN/m² apply to lower heights only). ${slowerText(model.pressure.method)}, choose another frame or check the use with the manufacturer.`)
    : L(`σ_max = ${f(all.fw.pressure.sigma)} kN/m² > ${pLim} kN/m²: Der Stützbock ist laut Hersteller nur bis ${pLim} kN/m² bemessen. ${slowerText(model.pressure.method)} oder einen anderen Bock wählen.`, `σ_max = ${f(all.fw.pressure.sigma)} kN/m² > ${pLim} kN/m²: according to the manufacturer the frame is designed for up to ${pLim} kN/m² only. ${slowerText(model.pressure.method)} or choose another frame.`) });
  // Bockabstand: aus der Ankerkraft gerechnet; zu eng ist unpraktisch, über der Tabelle des Herstellers nicht zulässig
  const bd = all.fw.brace;
  if (bd) {
    const row = all.fw.braceRow;
    const src = fr ? ` (${nm(fr.name)}, Belastungstabelle S. ${fr.page})` : '';
    const srcEn = fr ? ` (${nm(fr.name)}, load table p. ${fr.page})` : '';
    // Tabellenwert e_max und der Abstand aus den Ankern (auf 5 cm abgerundet), nicht das endgültige e (Prüfrunde 14.12.)
    if (bd.limited) out.push({ kind: 'note', text: L(`Bockabstand auf e = ${f(bd.emax)} m begrenzt: grösste Einflussbreite in der Tabelle des Herstellers${src}. Die Anker allein hätten e = ${f(bd.eCalc)} m erlaubt (auf 5 cm abgerundet).`, `Frame spacing limited to e = ${f(bd.emax)} m: largest tributary width in the manufacturer’s table${srcEn}. The anchors alone would allow e = ${f(bd.eCalc)} m (rounded down to 5 cm).`) });
    const overP = fr && pLim && all.fw.pressure.sigma > pLim + 1e-9;
    if (bd.outside && !overP) out.push({ kind: 'warn', path: 'system.brace.frame', text: L(`H = ${f(all.fw.H)} m mit σ_max = ${f(all.fw.pressure.sigma)} kN/m² steht nicht in der Belastungstabelle${src}. Die Einflussbreite ist auf den kleinsten Wert der Tabelle begrenzt (e ≤ ${f(bd.emax)} m); den Einsatz mit dem Hersteller klären.`, `H = ${f(all.fw.H)} m with σ_max = ${f(all.fw.pressure.sigma)} kN/m² is not in the load table${srcEn}. The tributary width is limited to the smallest value in the table (e ≤ ${f(bd.emax)} m); check the use with the manufacturer.`) });
    if (bd.emax && bd.mode === 'given' && bd.e > bd.emax + 1e-9) out.push({ kind: 'warn', path: 'system.brace.spacing', text: L(`e = ${f(bd.e)} m > ${f(bd.emax)} m: Der Hersteller gibt für diesen Bock höchstens ${f(bd.emax)} m Einflussbreite an${src}. Bockabstand e auf höchstens ${f(bd.emax)} m setzen oder Abstand „berechnen“ wählen.`, `e = ${f(bd.e)} m > ${f(bd.emax)} m: the manufacturer allows at most ${f(bd.emax)} m tributary width for this frame${srcEn}. Set the frame spacing e to at most ${f(bd.emax)} m or choose spacing “calculate”.`) });
    // Bock ohne Belastungstabelle: Abstand nur aus der Verankerung, Strebe, Pfosten und Anschlüsse nicht nachgewiesen
    if (!bd.emax) out.push({ kind: 'warn', path: 'system.brace.frame', text: fr
      ? L(`${nm(fr.name)}: Keine frei zugängliche Belastungstabelle hinterlegt. e = ${f(bd.e)} m folgt nur aus den Ankern${bd.byWaler && bd.byWaler.a !== null ? ' und dem Gurt' : ''}; Strebe (S = ${f(bd.per.S)} kN je Bock), Pfosten und Anschlüsse nach der Unterlage des Herstellers prüfen.`, `${nm(fr.name)}: no freely accessible load table stored. e = ${f(bd.e)} m follows from the anchors${bd.byWaler && bd.byWaler.a !== null ? ' and the waler' : ''} only; check strut (S = ${f(bd.per.S)} kN per frame), post and connections against the manufacturer’s document.`)
      : L(`Eigener Bock: e = ${f(bd.e)} m folgt nur aus den Ankern${bd.byWaler && bd.byWaler.a !== null ? ' und dem Gurt' : ''}. Strebe (S = ${f(bd.per.S)} kN je Bock), Pfosten und Anschlüsse sind hier nicht nachgewiesen.`, `Own frame: e = ${f(bd.e)} m follows from the anchors${bd.byWaler && bd.byWaler.a !== null ? ' and the waler' : ''} only. Strut (S = ${f(bd.per.S)} kN per frame), post and connections are not checked here.`) });
    // eigener Bock: Gurte über dem Strebenanschluss lassen den Pfosten auskragen (Biegung nicht nachgewiesen)
    if (!fr && bd.above.length) out.push({ kind: 'warn', path: 'system.brace.hd', text: L(`Gurt ${bd.above.join(', ')} über dem Strebenanschluss h_d = ${f(bd.hd)} m: Der Pfosten kragt dort aus, seine Biegung ist nicht nachgewiesen. Strebe höher anschliessen oder Pfosten nachweisen.`, `Waler ${bd.above.join(', ')} above the strut connection h_d = ${f(bd.hd)} m: the post cantilevers there and its bending is not checked. Connect the strut higher or check the post.`) });
    // Wand kürzer als zwei Abstände: trotzdem zwei Böcke
    if (row && row.raised) out.push({ kind: 'note', text: L(`Wand kürzer als zwei Bockabstände: trotzdem zwei Böcke (sonst dreht die Schalung um den einen), im Abstand ${fm(row.s)} m. Die Böcke sind mit e = ${f(bd.e)} m gerechnet, das liegt auf der sicheren Seite${walerRaised ? `; der ${all.fw.panel ? 'Riegel' : 'Gurt'} mit seiner wirklichen Spannweite l = ${fm(row.s)} m` : ''}.`, `Wall shorter than two frame spacings: still two frames (otherwise the formwork rotates about the single one), spaced ${fm(row.s)} m. The frames are calculated with e = ${f(bd.e)} m, which is on the safe side${walerRaised ? `; the waler with its actual span l = ${fm(row.s)} m` : ''}.`) });
    // sehr eng nur, wenn schon die Anker es verlangen (nicht, wenn der Gurt den Abstand verkleinert hat)
    if (bd.mode === 'calc' && (bd.byWaler ? bd.byWaler.a0 : bd.e) < 0.75 - 1e-9) {
      const per = bd.anchor.FA * 1.0;
      out.push({ kind: 'warn', text: L(`Sehr enge Bockstellung: e = ${f(bd.e)} m, das sind ${row ? row.n : '?'} Böcke. Der Abstand kommt aus der Ankerkraft: e = Tragkraft der Anker je Bock / F_A = ${f(bd.anchorF)} / ${f(bd.anchor.FA)} kN/m. Die Doka-Tabellen rechnen mit 0.75 m bis 1.25 m je Bock (Variabel S. 14, AL S. 26). Mehr oder stärkere Anker je Bock wählen: Für e = 1.00 m muss ein Bock F_A = ${f(per)} kN verankern.`, `Very close frame spacing: e = ${f(bd.e)} m, i.e. ${row ? row.n : '?'} frames. The spacing follows from the anchor force: e = anchor capacity per frame / F_A = ${f(bd.anchorF)} / ${f(bd.anchor.FA)} kN/m. The Doka tables use 0.75 m to 1.25 m per frame (Variabel p. 14, AL p. 26). Choose more or stronger anchors per frame: for e = 1.00 m one frame must anchor F_A = ${f(per)} kN.`) });
    }
  }
  if (model.pressure.method === 'din' && model.pressure.din.cls === 'SVB') out.push({ kind: 'note', text: L('SVB von unten gepumpt: mindestens hydrostatisch rechnen (Verfahren „Frischbeton voll hydrostatisch“).', 'SCC pumped from below: use at least hydrostatic pressure (method “Fresh concrete fully hydrostatic”).') });
  return out;
}

// Quellen (frei zugänglich) – erscheinen in der App und im Ausdruck
export function sourcesHtml() {
  const items = [
    L('<strong>DIN 18218:2010-01</strong> Frischbetondruck auf lotrechte Schalungen – Formeln, Faktor K₁, Wichte, Temperatur und Grenzen nach der frei zugänglichen Leseprobe aus W. Malpricht: <em>Schalungsplanung – Ein Lehr- und Übungsbuch</em>, Carl Hanser Verlag, München 2010 (ISBN 978-3-446-42044-1), Kap. 2.4 Frischbetondruck, S. 33–38 (Tab. 2.3 S. 35, Tab. 2.4 S. 36, Temperatur S. 36–37), abgerufen 22.12.2026: <a href="http://www.schalungsplanung.de/handout/Kapitel_2-4.pdf" rel="noopener">schalungsplanung.de/handout/Kapitel_2-4.pdf</a>',
      '<strong>DIN 18218:2010-01</strong> Fresh concrete pressure on vertical formwork – formulas, factor K₁, unit weight, temperature and limits after the freely available sample chapter from W. Malpricht: <em>Schalungsplanung – Ein Lehr- und Übungsbuch</em>, Carl Hanser Verlag, Munich 2010 (ISBN 978-3-446-42044-1), ch. 2.4 <em>Frischbetondruck</em> (fresh concrete pressure), pp. 33–38 (tab. 2.3 p. 35, tab. 2.4 p. 36, temperature pp. 36–37), retrieved 22.12.2026: <a href="http://www.schalungsplanung.de/handout/Kapitel_2-4.pdf" rel="noopener">schalungsplanung.de/handout/Kapitel_2-4.pdf</a>'),
    L('<strong>DIN 18218:2010-01, F5, F6 und SVB:</strong> σ<sub>hk,max</sub> = 25 + C · v · K₁ ≥ 30 kN/m² mit C = 30 / 38 / 33 nach A. Schmitt: <em>Beitrag zur realitätsnahen Beschreibung des horizontalen Frischbetondrucks in Elementwänden mit integriertem Dämmstoff</em>, Dissertation TU Kaiserslautern 2017, Tab. 2-3: <a href="https://kluedo.ub.rptu.de/frontdoor/index/index/docId/4807" rel="noopener">kluedo.ub.rptu.de</a>; für SVB bestätigt durch Y. Gamil, J. Nilimaa, M. Emborg: <em>Lateral Formwork Pressure for Self-Compacting Concrete</em>, Materials 14 (2021) 4767, Gl. (6) und Bild 3: <a href="https://doi.org/10.3390/ma14164767" rel="noopener">doi.org/10.3390/ma14164767</a>. Die Leseprobe oben nennt dafür abweichend C · v · K₁ (44 / 62.5 / 52.5; S. 35, Tab. 2.3); das passt nicht zu Bild 3.',
      '<strong>DIN 18218:2010-01, F5, F6 and SCC:</strong> σ<sub>hk,max</sub> = 25 + C · v · K₁ ≥ 30 kN/m² with C = 30 / 38 / 33 after A. Schmitt: <em>Beitrag zur realitätsnahen Beschreibung des horizontalen Frischbetondrucks in Elementwänden mit integriertem Dämmstoff</em>, doctoral thesis TU Kaiserslautern 2017, tab. 2-3: <a href="https://kluedo.ub.rptu.de/frontdoor/index/index/docId/4807" rel="noopener">kluedo.ub.rptu.de</a>; for SCC confirmed by Y. Gamil, J. Nilimaa, M. Emborg: <em>Lateral Formwork Pressure for Self-Compacting Concrete</em>, Materials 14 (2021) 4767, eq. (6) and fig. 3: <a href="https://doi.org/10.3390/ma14164767" rel="noopener">doi.org/10.3390/ma14164767</a>. The sample chapter above gives C · v · K₁ (44 / 62.5 / 52.5; p. 35, tab. 2.3) instead; this does not match fig. 3.'),
    L('Bemessung von Schalhaut, Träger und Gurt, γ_F = 1.5, Kennwerte Mehrschichtenplatte 21 mm und Holzschalungsträger H 20: Musterlösung Aufgabe 4.1 (Stützenschalung) zum selben Buch (PDF vom 13.08.2010, ohne Seitenzahlen; γ_F, Schalhaut und Träger PDF-S. 3–6), dort auch die Spannweite des Säulenriegels ℓ = Stützenseite + 2 · 0.20 m und die Anker aussen an den Ecken (PDF-S. 6–8, Bild 5), abgerufen 22.12.2026: <a href="http://www.schalungsplanung.de/handout/Aufgabe_4-1.pdf" rel="noopener">schalungsplanung.de/handout/Aufgabe_4-1.pdf</a>',
      'Design of sheathing, beam and waler, γ_F = 1.5, values of 21 mm plywood and timber beam H 20: model solution to task 4.1 (column formwork) of the same book (PDF dated 13.08.2010, no page numbers; γ_F, sheathing and beam PDF pp. 3–6), also the span of the column waler ℓ = column side + 2 · 0.20 m with the ties outside at the corners (PDF pp. 6–8, fig. 5), retrieved 22.12.2026: <a href="http://www.schalungsplanung.de/handout/Aufgabe_4-1.pdf" rel="noopener">schalungsplanung.de/handout/Aufgabe_4-1.pdf</a>'),
    L('Tragkraft der Ankerstäbe (15 FA: 90 kN, 20 FA: 160 kN, 26 FA: 283 kN, Muttern und Muffen 26 E: 250 kN): Broschüre <em>DYWIDAG FormTies, Schalungsankersysteme</em>, Stand 05/2026, S. 3: <a href="https://concrete.dywidag.com/de/dateien/dywidag-formties-brochure" rel="noopener">concrete.dywidag.com</a>',
      'Capacity of tie rods (15 FA: 90 kN, 20 FA: 160 kN, 26 FA: 283 kN, nuts and couplers 26 E: 250 kN): brochure <em>DYWIDAG FormTies, Schalungsankersysteme</em>, edition 05/2026, p. 3: <a href="https://concrete.dywidag.com/de/dateien/dywidag-formties-brochure" rel="noopener">concrete.dywidag.com</a>'),
    L('Verfahren nach Ertingshausen/Specht: P = (7.5·v + 21)·K mit Beiwert K nach Konsistenz und Betontemperatur (Unterrichtsunterlage, vom Autor der App am 10.12.2026 freigegeben). Grundlage: H. Ertingshausen, <em>Über den Schalungsdruck von Frischbeton</em>, Heft 5, Institut für Baustoffkunde und Stahlbetonbau, TH Braunschweig, März 1965, 97 S. (eigene Messungen und Vorschläge für den grössten Schalungsdruck: Abschnitt 5.4, S. 75–78), abgerufen 22.12.2026: <a href="https://leopard.tu-braunschweig.de/receive/dbbs_mods_00063531" rel="noopener">leopard.tu-braunschweig.de</a>',
      'Method after Ertingshausen/Specht: P = (7.5·v + 21)·K with factor K by consistency and concrete temperature (course material, released by the app’s author on 10.12.2026). Background: H. Ertingshausen, <em>Über den Schalungsdruck von Frischbeton</em>, issue 5, Institut für Baustoffkunde und Stahlbetonbau, TH Braunschweig, March 1965, 97 pp. (own measurements and proposals for the maximum formwork pressure: section 5.4, pp. 75–78), retrieved 22.12.2026: <a href="https://leopard.tu-braunschweig.de/receive/dbbs_mods_00063531" rel="noopener">leopard.tu-braunschweig.de</a>'),
    L('Querschnittswerte der Gurtprofile (UPN, UPE, IPE, HEA, HEB): gemeinsame Profiltabelle von StatiCulator und BeamSmith, aus der Geometrie gerechnet (Abmessungen nach EN 10365:2017 und DIN 1026-1:2009-09; Stichprobe gegen ArcelorMittal <em>Sections and Merchant Bars – Sales Programme</em>, Ausgabe 2026-V3, S. 58, 68 und 109, abgerufen 22.12.2026: <a href="https://sections.arcelormittal.com/products_and_solutions/Product_catalogues/EN" rel="noopener">sections.arcelormittal.com</a>).', 'Section properties of the waler sections (UPN, UPE, IPE, HEA, HEB): shared section table of StatiCulator and BeamSmith, computed from the geometry (dimensions to EN 10365:2017 and DIN 1026-1:2009-09; spot-checked against ArcelorMittal <em>Sections and Merchant Bars – Sales Programme</em>, edition 2026-V3, pp. 58, 68 and 109, retrieved 22.12.2026: <a href="https://sections.arcelormittal.com/products_and_solutions/Product_catalogues/EN" rel="noopener">sections.arcelormittal.com</a>).'),
    L('Schräge Verankerung des Stützbocks (Anker unter 45° in der Bodenplatte, Ankerzugkraft F_A = √(H² + V²), Umlenkkraft U = 2·F_A·sin(β/2) mit β = α − 45°): MEVA, <em>Stützbock STB – Belastungstabellen</em>, Stand 11/2019, Vorbemerkungen, S. STB-87, abgerufen 22.12.2026: <a href="https://kenobi.meva.net/de-ch/wp-content/uploads/sites/29/2022/05/STB-Belastungstabelle-dt.pdf" rel="noopener">meva.net</a>',
      'Inclined anchorage of the brace frame (anchor at 45° in the base slab, anchor force F_A = √(H² + V²), deviation force U = 2·F_A·sin(β/2) with β = α − 45°): MEVA, <em>Stützbock STB – Belastungstabellen</em> (load tables), edition 11/2019, preliminary notes, p. STB-87, retrieved 22.12.2026: <a href="https://kenobi.meva.net/de-ch/wp-content/uploads/sites/29/2022/05/STB-Belastungstabelle-dt.pdf" rel="noopener">meva.net</a>'),
    L('Neigung der Anker bei den Stützböcken des Katalogs: Doka „Anker im Winkel 45° einbauen!“ (Anwenderinformation Abstützbock Variabel 11/2019, S. 46, und Abstützbock AL 10/2022, S. 36, „Einbau von Schrägankern“: 10° steiler erhöht die Ankerlast um über 20 %; abgerufen 22.12.2026), PERI V-Ankerhalter für 45°, andere Verankerungen nur mit eigenem statischem Nachweis (SB Brace Frame, Instructions V2.0, A3), MEVA Arretierungshilfen 45° (Stützbock STB, Aufbau- und Verwendungsanleitung 11/2019, STB-18), Hünnebeck SB-Ankerlager für 35° bis 55° (Stützböcke, Aufbau- und Verwendungsanleitung 02/2019, S. 21). Einen senkrechten Anker zeigt keine dieser Unterlagen: Die App verankert darum immer schräg.',
      'Anchor inclination for the brace frames of the catalogue: Doka “install anchors at 45°!” (user information brace frame Variabel 11/2019, p. 46, and brace frame AL 10/2022, p. 36, “installing inclined anchors”: 10° steeper raises the anchor load by more than 20 %; retrieved 22.12.2026), PERI V-tie holder for 45°, other anchorages only with separate static proof (SB Brace Frame, Instructions V2.0, A3), MEVA positioning aids 45° (brace frame STB, instructions for assembly and use 11/2019, STB-18), Hünnebeck SB anchor bearing for 35° to 55° (brace frames, instructions 02/2019, p. 21). None of these documents shows a vertical anchor: the app therefore always anchors inclined.'),
  ];
  items.push(...trenchSourceItems());
  const cat = catalogSourcesHtml();
  return `<ol class="sch-sources">${items.map((x) => `<li>${subs(x)}</li>`).join('')}</ol><h3 class="sch-sub">${escapeHtml(L('Herstellerkatalog (Ankerstäbe, Schalungsplatten, Träger, Rahmenschalungen, Stützböcke, Dübel)', 'Manufacturer catalogue (tie rods, formwork sheets, beams, panel formwork, brace frames, anchors)'))}</h3><ul class="sch-sources">${cat.map((x) => `<li>${x}</li>`).join('')}</ul><p class="help">${subs(escapeHtml(L('Werte der Hersteller: zulässige Lasten bzw. Richtwerte wie in den Unterlagen; Bemessungswerte der Träger = 1.5 × zulässig, der Schalungsplatten f_d = 0.9 · f_k / 1.3 (wie Doka, Formwork sheets S. 6). Die Unterlagen und die Typenstatik des Herstellers gehen immer vor.', 'Manufacturer values: permissible loads or recommended values as in the documents; design values of the beams = 1.5 × permissible, of the formwork sheets f_d = 0.9 · f_k / 1.3 (as Doka, Formwork sheets p. 6). The manufacturer’s documents and type calculations always take precedence.')))}</p><p class="help">${escapeHtml(L('Alle Beispiele haben eigene Zahlen. Werte aus Normen und Herstellerunterlagen vor Gebrauch selbst prüfen.', 'All examples use their own numbers. Check values from standards and manufacturer documents before use.'))}</p>`;
}

export const tieName = (type) => (TIES[type] ? nm(TIES[type].name) : L('eigene Tragkraft', 'own capacity'));

// ---------- Meldung direkt an der Eingabe ----------

// Kern einer Meldung für die Zeile unter dem Feld: der erste Satz, höchstens max Zeichen. Abkürzungen („z. B.“,
// „S. 12“) und Dezimalpunkte beenden den Satz nicht.
const ABBR = /(?:^|[\s(„"])(?:z|B|d|h|u|a|e|g|i|S|p|Nr|ca|bzw|max|min|zul|vgl|inkl|approx|Gr|Abb|Tab)\.$/;
export function shortText(text, max = 150) {
  const s = String(text).trim();
  let out = s;
  const re = /[.!?](?=\s+[A-ZÄÖÜ„"(])/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const head = s.slice(0, m.index + 1);
    if (ABBR.test(head)) continue;
    out = head;
    break;
  }
  if (out.length > max) out = `${out.slice(0, out.lastIndexOf(' ', max - 1)).replace(/[\s,;:–(]+$/, '')} …`;
  return out;
}

// Was an welcher Eingabe steht: { marks: [{ path, kind, text, short, list, index }], rows: { schlüssel: kind } }.
// kind 'error' Eingabefehler (rot, aria-invalid), 'bad' Nachweis nicht erfüllt (rot), 'warn' Warnung (orange).
// list/index: Platz der vollen Meldung im Ergebnis ('inputIssues' bzw. 'messages') für den Sprung dorthin.
// rows: Zeilen der Schalungsteile, deren Ausnutzung über 100 % liegt bzw. „prüfen“ zeigt.
// Hinweise (kind 'note') und Meldungen ohne eindeutige Eingabe (Zug am Fuss, Grundbruch, Widerlager) bleiben unten.
export function fieldMarks(model, all, msgs = null) {
  const marks = [];
  const rows = {};
  // soft: Hinweis am Feld, der in fixit.js nicht als „prüfen“ zählt (U-Bohlen, Rechenrunde 24.12. (2), Punkt 6)
  const add = (x, kind, list, index) => marks.push({ path: x.path, kind, text: x.text, short: shortText(x.text), list, index, ...(x.soft ? { soft: true } : {}) });
  if (all.issues && all.issues.length) {
    all.issues.forEach((x, i) => { if (x.path) add(x, 'error', 'inputIssues', i); });
    return { marks, rows };
  }
  (msgs || messages(model, all)).forEach((x, i) => { if (x.kind === 'warn' && x.path) add(x, 'warn', 'messages', i); });
  const bad = (eta) => !(eta <= 1 + 1e-9);
  const pct = (eta) => (Number.isFinite(eta) ? L(`Nachweis nicht erfüllt: Ausnutzung ${Math.max(101, Math.round(eta * 100))} %`, `Check not satisfied: utilisation ${Math.max(101, Math.round(eta * 100))} %`) : L('Nachweis nicht erfüllt', 'Check not satisfied'));
  // steht am Feld schon die Warnung dazu (Deckenstütze, Rohr nicht nachweisbar), wird sie rot statt doppelt
  const check = (path, eta) => {
    if (!bad(eta)) return;
    const have = marks.filter((k) => k.path === path);
    if (have.length) for (const k of have) k.kind = 'bad';
    else marks.push({ path, kind: 'bad', text: pct(eta), short: pct(eta), list: null, index: -1 });
  };
  const r = all.trench;
  if (r && !r.box) {
    check(r.soldier ? 'trench.post.profile' : 'trench.sheet.profile', r.wall.eta);
    check('trench.waler.profile', r.waler.gov.waler.eta);
    check('trench.strut.profile', r.strut.eta);
  }
  if (r && r.box) check('trench.box.L', Math.max(...r.box.plates.filter((q) => q.loaded).map((q) => q.eta)));
  if (all.fw && all.fw.pushed && all.fw.pushed.length) {
    // System ohne Druckanker nicht tragfähig: die Meldung am Feld wird rot (ausgefallene Anker bleiben Hinweis)
    for (const k of marks) if (/^(system\.gurts\.\d+|system\.auto\.n)$/.test(k.path) && /^(System ohne Druckanker nicht tragfähig|System not stable without ties in compression)/.test(k.text)) k.kind = 'bad';
  }
  if (all.fw && all.fw.foot && !all.fw.foot.low) {
    // Ohne Fusslager nicht tragfähig (Lage der Gurte): die Meldung am Gurtfeld wird rot
    for (const k of marks) if (/^(system\.gurts\.\d+|system\.auto\.(bottom|top))$/.test(k.path) && /^(Ohne Fusslager nicht tragfähig|Not stable without a foot support)/.test(k.text)) k.kind = 'bad';
  }
  if (all.fw) {
    for (const [key, html] of Object.entries(partsResults(model, all))) {
      if (/sch-pill bad/.test(html)) rows[key] = 'bad';
      else if (/sch-pill warn/.test(html)) rows[key] = 'warn';
    }
  }
  return { marks, rows };
}
