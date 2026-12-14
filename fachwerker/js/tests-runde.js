// Tests zur Prüfrunde 19.12.2026 (unabhängige Gegenprüfung): je bestätigtem Fund ein Test. Die Nummern (TX-…, RE-…,
// ZE-…, UI-…) sind die der Zusammenführung im Bericht. Eigene Beispiele, keine Zahlen aus Kursunterlagen.
import { issueEntries, alphaInput, headErrorText, fileBaseName, UI_TEXTS, forcesHtml, resultTexts, encodeLink, decodeLink, fitHeight, svgHeight, PRINT_WIDTH, PRINT_CREMONA_H, PRINT_CREMONA_TOTAL, statusHtml, nodeOptions, LAZY_NODES } from './app.js';
import { inputIssues, clone, sanitizeModel } from './model.js';
import { messageText, limitText, MESSAGES, shownName } from './messages.js';
import { EXAMPLES } from './examples.js';
import { solveTruss } from './truss-core.js';
import { planSolution } from './truss-plan.js';
import { renderSolution } from './solution.js';
import { drawFigure, chainTexts, groupLength } from './figure.js';
import { fadePeek } from './lever.js';
import { cremonaPlan, polygonVariants, forcePolygon } from './cremona.js';
import { drawCremona, drawPolygonThumb } from './force-figure.js';
import { setLanguage } from './i18n.js';

const example = (id) => clone(EXAMPLES.find((e) => e.id === id).model);

// Zweistab mit schräger Last (eigenes Beispiel): Last F1 schräg nach rechts unten
function obliqueModel() {
  return {
    title: '',
    nodes: [{ id: 0, x: 0, z: 0, name: '' }, { id: 1, x: 4, z: 0, name: '' }, { id: 2, x: 2, z: 1.5, name: '' }],
    bars: [{ id: 0, a: 0, b: 2, name: '' }, { id: 1, a: 1, b: 2, name: '' }, { id: 2, a: 0, b: 1, name: '' }],
    supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'los', side: 'unten' }],
    loads: [{ id: 0, node: 2, F: 35, angle: 300, name: '' }],
  };
}

function inputGroup() {
  const checks = [];
  setLanguage('de', { store: false });
  // TX-1: ungültiger Winkel – eigene Meldung, nur das α-Feld ist gemeint, nicht der gültige Betrag
  const angleBad = obliqueModel();
  angleBad.loads[0].angle = NaN;
  const angleIssues = inputIssues(angleBad);
  const angleEntries = issueEntries(angleBad, { roman: false }).filter((e) => e.level === 'error');
  checks.push({ ok: angleIssues.length === 1 && angleIssues[0].code === 'loadAngle' && angleEntries.length === 1 && angleEntries[0].field === 'alpha'
    && /Winkel α/.test(angleEntries[0].message) && !/Betrag/.test(angleEntries[0].message),
  text: 'TX-1: ungültiger Winkel α meldet den Winkel (Code loadAngle) und markiert nur das α-Feld, nicht den gültigen Betrag' });
  const forceBad = obliqueModel();
  forceBad.loads[0].F = NaN;
  const forceEntries = issueEntries(forceBad, { roman: false }).filter((e) => e.level === 'error');
  checks.push({ ok: forceEntries.length === 1 && forceEntries[0].field === 'F' && /Betrag/.test(forceEntries[0].message),
    text: 'TX-1: ungültiger Betrag meldet den Betrag und markiert das Feld F' });
  // TX-7: ungültiges z markiert z (nicht x) und die Meldung nennt das Feld und die Abhilfe
  const zBad = obliqueModel();
  zBad.nodes[2].z = NaN;
  const zEntries = issueEntries(zBad, { roman: false }).filter((e) => e.level === 'error');
  checks.push({ ok: zEntries.length === 1 && zEntries[0].field === 'z' && /^z fehlt oder ist keine Zahl – Lage in m eingeben$/.test(zEntries[0].message)
    && headErrorText(zEntries) === 'Knoten 3: z fehlt oder ist keine Zahl – Lage in m eingeben – das Feld ist rot markiert.',
  text: 'TX-7: ungültiges z markiert z, Meldung „z fehlt oder ist keine Zahl – Lage in m eingeben“ (ohne doppeltes „Knoten“)' });
  // TX-7: Eingabemeldungen sagen, was zu tun ist (Abhilfe nach „–“)
  const params = { otherName: '2', field: 'x' };
  const withRemedy = ['nodeCoord', 'nodeSame', 'barNode', 'barSelf', 'barZero', 'barDouble', 'nodeOnBar', 'supportNode', 'supportDouble', 'loadNode', 'loadValue', 'loadAngle'];
  const lacking = [];
  for (const language of ['de', 'en']) {
    setLanguage(language, { store: false });
    for (const code of withRemedy) if (!/ – \S/.test(messageText({ code, params }))) lacking.push(`${language}:${code}`);
  }
  setLanguage('de', { store: false });
  checks.push({ ok: !lacking.length && withRemedy.every((code) => MESSAGES[code]), text: `TX-7: alle Eingabemeldungen nennen eine Abhilfe (DE und EN)${lacking.length ? ` – ohne: ${lacking.join(', ')}` : ''}` });
  // TX-7: Grenze erreicht – Skizze und Knopf melden dasselbe mit der Zahl
  setLanguage('en', { store: false });
  const en = [limitText('nodes'), limitText('bars'), limitText('loads')];
  setLanguage('de', { store: false });
  checks.push({ ok: limitText('nodes') === 'Höchstens 200 Knoten.' && limitText('bars') === 'Höchstens 500 Stäbe.' && limitText('loads') === 'Höchstens 400 Lasten.'
    && en.join('|') === 'At most 200 nodes.|At most 500 bars.|At most 400 loads.', text: 'TX-7: Grenze erreicht – eine Meldung mit Zahl („Höchstens 200 Knoten.“) für Knopf und Skizze' });
  // RE-2: α ausserhalb 0 bis 90° wird nicht still in einen anderen Quadranten umgedeutet
  checks.push({ ok: [-30, 120, 90.5, -0.1, 400].every((a) => Number.isNaN(alphaInput(String(a)))) && Number.isNaN(alphaInput('abc')) && Number.isNaN(alphaInput(''))
    && alphaInput('0') === 0 && alphaInput('90') === 90 && alphaInput('30°') === 30 && Math.abs(alphaInput('3:2') - 33.690067525979785) < 1e-12,
  text: 'RE-2: α nur von 0 bis 90° oder als Steigung; −30, 120, 90.5 und Text sind ungültig statt umgedeutet' });
  // Nachtrag: Steigung mit Minus („-3:2“, „3:−2“) war still 3:2, während −30 rot abgewiesen wird
  checks.push({ ok: ['-3:2', '3:-2', '−3:2', '3:−2', '-3:-2'].every((x) => Number.isNaN(alphaInput(x))) && Math.abs(alphaInput('3:2') - 33.690067525979785) < 1e-12 && alphaInput('0:1') === 90 && alphaInput('1:0') === 0,
    text: 'Nachtrag: Steigung mit Minus (-3:2, 3:−2) ist ungültig wie −30°, 3:2, 0:1 und 1:0 bleiben gültig' });
  return { title: 'Prüfrunde 19.12: Eingabe und Meldungen', checks };
}

// Dreieck mit zwei Festlagern (eigenes Beispiel): eine Lagerkomponente zu viel, überzählig ist nur der Untergurt
function twoPinned() {
  const m = obliqueModel();
  m.supports = [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'fest', side: 'unten' }];
  m.loads[0].angle = 270;
  return m;
}

function textGroup() {
  const checks = [];
  setLanguage('en', { store: false });
  const enName = fileBaseName('');
  const enMechanism = messageText({ code: 'mechanismUnloaded', params: { nodes: ['2'] } });
  setLanguage('de', { store: false });
  // TX-2: Dateiname ohne Titel in der Sprache der Oberfläche
  checks.push({ ok: enName === 'truss' && fileBaseName('') === 'fachwerk' && fileBaseName('Dach 1') === 'Dach_1', text: 'TX-2: Dateiname ohne Titel EN „truss“, DE „fachwerk“' });
  // TX-3: EN wie DE: die waagrechte Lagerkraft ist 0 (nicht „Bx = 0“, Lager B kann Bx ≠ 0 haben)
  checks.push({ ok: !/Bx = 0/.test(enMechanism) && /horizontal support reaction is 0/.test(enMechanism), text: 'TX-3: EN „the horizontal support reaction is 0“ statt „Bx = 0“' });
  // TX-4: kein „Kräfteplan“/„force diagram“ und kein „Druck“ für den Ausdruck
  const t = example('trapez');
  const tr = solveTruss(t);
  const legend = drawFigure(t, tr, { width: 1000, colorBy: 'bar' }).svg;
  setLanguage('en', { store: false });
  const legendEn = drawFigure(t, tr, { width: 1000, colorBy: 'bar' }).svg;
  setLanguage('de', { store: false });
  const words = [...UI_TEXTS.colorByBar, ...UI_TEXTS.styleTip, legend, legendEn].join(' ');
  checks.push({ ok: !/Kräfteplan|force diagram|Druck und Bild/.test(words) && UI_TEXTS.colorByBar[0] === 'je Stab (wie Cremonaplan)' && /Ausdruck und Bild/.test(UI_TEXTS.styleTip[0])
    && /wie im Cremonaplan/.test(legend) && /as in the Cremona diagram/.test(legendEn), text: 'TX-4: „Cremonaplan“ statt „Kräfteplan“ in Farbwahl, Stil-Tooltip und Legende; „Ausdruck“ statt „Druck“' });
  // TX-5: Köpfe der Lagertabelle gross und „waagrecht/senkrecht“ wie sonst
  const head = forcesHtml(t, tr, { decimals: 2 });
  setLanguage('en', { store: false });
  const headEn = forcesHtml(t, tr, { decimals: 2 });
  setLanguage('de', { store: false });
  checks.push({ ok: head.includes('Waagrecht [kN]') && head.includes('Senkrecht [kN]') && !/vertikal|>horizontal/.test(head) && headEn.includes('Horizontal [kN]') && headEn.includes('Vertical [kN]'),
    text: 'TX-5: Lagertabelle „Waagrecht [kN] | Senkrecht [kN]“ (EN „Horizontal | Vertical“), gross wie die übrigen Köpfe' });
  // TX-6: ein einziger überzähliger Stab in der Einzahl (Meldung, Lösungsweg, Erklärtext)
  const m = twoPinned();
  const r = solveTruss(m);
  const warn = resultTexts(m, r, { roman: false }).warnings.join(' ');
  const sol = renderSolution(m, r, planSolution(m, r, {}), { decimals: 2, explain: true });
  setLanguage('en', { store: false });
  const warnEn = resultTexts(m, r, { roman: false }).warnings.join(' ');
  const solEn = renderSolution(m, r, planSolution(m, r, {}), { decimals: 2, explain: true });
  setLanguage('de', { store: false });
  const one = r.status === 'indeterminate' && r.redundant && r.redundant.bars.length === 1;
  checks.push({ ok: one && /Überzählig ist der Stab S3\. Ihn entfernen/.test(warn) && !/Stäbe aus diesem Teil|Einen davon/.test(warn)
    && /überzählig ist der Stab/.test(sol) && !/ein Stab aus/.test(sol) && /Bar S3 is redundant\. Remove it/.test(warnEn) && !/among|one of/.test(warnEn + solEn),
  text: 'TX-6: ein überzähliger Stab in der Einzahl („Überzählig ist der Stab S3. Ihn entfernen …“, EN „Bar S3 is redundant“)' });
  return { title: 'Prüfrunde 19.12: Texte', checks };
}

// Dreieck mit Pfosten (eigenes Beispiel): kleine Last 0.3 kN am Pfostenfuss, der Pfosten trägt +0.30 kN Zug
function postModel(small = 0.3) {
  const m = {
    title: '',
    nodes: [{ id: 0, x: 0, z: 0, name: '' }, { id: 1, x: 3, z: 0, name: '' }, { id: 2, x: 6, z: 0, name: '' }, { id: 3, x: 3, z: 2.5, name: '' }],
    bars: [{ id: 0, a: 0, b: 1, name: '' }, { id: 1, a: 1, b: 2, name: '' }, { id: 2, a: 0, b: 3, name: '' }, { id: 3, a: 3, b: 2, name: '' }, { id: 4, a: 1, b: 3, name: '' }],
    supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 2, kind: 'los', side: 'unten' }],
    loads: [{ id: 0, node: 3, F: 12, angle: 270, name: '' }],
  };
  if (small) m.loads.push({ id: 1, node: 1, F: small, angle: 270, name: '' });
  return m;
}

function zeroGroup() {
  const checks = [];
  setLanguage('de', { store: false });
  // RE-1: „Nullstab“ nur bei echter 0, nicht schon, wenn die Kraft gerundet 0 ergibt (Entscheid 14.12.2026)
  const m = postModel();
  const r = solveTruss(m);
  const post = r.N[4];
  const table = forcesHtml(m, r, { decimals: 0 });
  const postRow = (table.match(/<tr data-ref="A:4">.*?<\/tr>/) || [''])[0];
  const svg = drawFigure(m, r, { width: 900, decimals: 0 }).svg;
  const postGroup = (svg.match(/<g class="fw-bar [^"]*"[^>]*data-ref="A:4"/) || svg.match(/data-ref="A:4"[^>]*class="fw-bar [^"]*"/) || [''])[0];
  const sol = renderSolution(m, r, planSolution(m, r, {}), { decimals: 0 });
  checks.push({ ok: Math.abs(post - 0.3) < 1e-9 && !/Nullstab/.test(postRow) && /fw-t">0</.test(postRow) && !/fw-zero/.test(postGroup) && /fw-tension/.test(postGroup)
    && !/Nullstab/.test(sol), text: 'RE-1: Pfosten mit +0.30 kN bei 0 Dezimalen: Tabelle „0“ in der Zugspalte, Skizze Zug (kein //), Lösungsweg ohne „Nullstab“' });
  const zeroModel = postModel(0);
  const r0 = solveTruss(zeroModel);
  const table0 = forcesHtml(zeroModel, r0, { decimals: 2 });
  const row0 = (table0.match(/<tr data-ref="A:4">.*?<\/tr>/) || [''])[0];
  checks.push({ ok: r0.N[4] === 0 && /Nullstab/.test(row0) && /fw-zero/.test(drawFigure(zeroModel, r0, { width: 900 }).svg), text: 'RE-1: echter Nullstab (ohne die kleine Last) heisst weiter „Nullstab“ mit //' });
  // Cremonaplan: gerundet 0 bleibt Zug (Zustand aus der echten Kraft, auch bei 0 Dezimalen)
  const plan = cremonaPlan(m, r);
  const out = plan && plan.ok ? drawCremona(plan, { decimals: 0 }) : null;
  const creSvg = out ? (typeof out === 'string' ? out : out.svg) : '';
  const postBar = plan && plan.bars ? plan.bars.find((b) => b.id === 4) : null;
  checks.push({ ok: Boolean(postBar) && postBar.state === 'tension' && creSvg.length > 0 && !/class="[^"]*\bff-null\b/.test(creSvg) && /class="[^"]*\bff-zug\b/.test(creSvg), text: 'RE-1: Cremonaplan zeichnet den Pfosten mit +0.30 kN als Zugstab, nicht als Nullstab' });
  return { title: 'Prüfrunde 19.12: Nullstab', checks };
}

function storeGroup() {
  const checks = [];
  // RE-3: Ein ungültiger Wert (NaN, im JSON null) bleibt beim Neuladen und im Link als rotes Feld erhalten, statt dass
  // die Last oder der Knoten still fehlt und ein anderes Ergebnis mit ✓ erscheint
  const m = obliqueModel();
  m.loads[0].F = NaN;
  const stored = sanitizeModel(JSON.parse(JSON.stringify(m)));
  const linked = decodeLink(encodeLink(m)).model;
  const codes = (model) => inputIssues(model).map((i) => i.code).join(',');
  checks.push({ ok: stored.loads.length === 1 && Number.isNaN(stored.loads[0].F) && codes(stored) === 'loadValue' && linked.loads.length === 1 && codes(linked) === 'loadValue'
    && solveTruss(stored).status === 'invalid', text: 'RE-3: Last mit ungültigem Betrag bleibt nach Neuladen und im Link erhalten (Feld rot, kein Ergebnis)' });
  const n = obliqueModel();
  n.nodes[2].x = NaN;
  const storedNode = sanitizeModel(JSON.parse(JSON.stringify(n)));
  checks.push({ ok: storedNode.nodes.length === 3 && storedNode.bars.length === 3 && storedNode.loads.length === 1 && codes(storedNode) === 'nodeCoord',
    text: 'RE-3: Knoten mit ungültigem x bleibt mit seinen Stäben und Lasten erhalten (Feld rot)' });
  const big = obliqueModel();
  big.loads[0].F = 1e12;
  const storedBig = sanitizeModel(JSON.parse(JSON.stringify(big)));
  checks.push({ ok: storedBig.loads.length === 1 && codes(storedBig) === 'loadRange', text: 'RE-3: Link mit F = 1e12 kN: Last bleibt, Meldung „Wert zu gross“ statt still zu fehlen' });
  const junk = sanitizeModel({ nodes: [{ id: 0, x: 0, z: 0 }, { id: 1, x: 'a', z: 0 }], bars: [], loads: [{ id: 0, node: 0, F: 'x', angle: 270 }] });
  checks.push({ ok: junk.nodes.length === 1 && junk.loads.length === 0, text: 'RE-3: fremde Daten (Text statt Zahl) fallen weiterhin weg' });
  return { title: 'Prüfrunde 19.12: Speichern und Link', checks };
}

// Wandkonsole (eigenes Beispiel): Loslager links an einem Knoten, den nur der waagrechte Stab hält
function wallModel(angle) {
  return {
    title: '',
    nodes: [{ id: 0, x: 0, z: 0, name: '' }, { id: 1, x: 0, z: 1.5, name: '' }, { id: 2, x: 4, z: 0, name: '' }],
    bars: [{ id: 0, a: 0, b: 2, name: '' }, { id: 1, a: 1, b: 2, name: '' }],
    supports: [{ node: 0, kind: 'los', side: 'links' }, { node: 1, kind: 'fest', side: 'links' }],
    loads: [{ id: 0, node: 2, F: 8, angle, name: '' }],
  };
}

function mechanismGroup() {
  const checks = [];
  setLanguage('de', { store: false });
  // RE-4: beweglich, aber im Gleichgewicht – bei Druck im haltenden Stab sagt die Warnung, dass es labil ist
  const down = wallModel(270);
  const rd = solveTruss(down);
  const wd = rd.warnings.find((w) => w.code === 'mechanismUnloaded');
  const textDown = resultTexts(down, rd, { roman: false }).warnings.join(' ');
  const solDown = renderSolution(down, rd, planSolution(down, rd, {}), { decimals: 2 });
  checks.push({ ok: rd.ok && rd.N[0] < 0 && wd && Array.isArray(wd.params.compressed) && wd.params.compressed.join() === '0' && /gedrückt: Dieses Gleichgewicht ist labil/.test(textDown) && /Der haltende Stab ist gedrückt/.test(solDown),
    text: 'RE-4: Wandkonsole mit Last nach unten: waagrechter Stab gedrückt → gelbe Meldung und Lösungsweg nennen das labile Gleichgewicht' });
  const up = wallModel(90);
  const ru = solveTruss(up);
  const wu = ru.warnings.find((w) => w.code === 'mechanismUnloaded');
  const textUp = resultTexts(up, ru, { roman: false }).warnings.join(' ');
  checks.push({ ok: ru.ok && ru.N[0] > 0 && wu && !wu.params.compressed && !/labil/.test(textUp) && ru.N.every((v, i) => Math.abs(v + rd.N[i]) < 1e-9),
    text: 'RE-4: dieselbe Konsole mit Last nach oben: Stab gezogen → keine Labil-Warnung, Ergebnisse unverändert' });
  return { title: 'Prüfrunde 19.12: beweglich, aber im Gleichgewicht', checks };
}

function figureGroup() {
  const checks = [];
  // RE-7: Knoten aufeinander (Stab der Länge 0, Eingabefehler): keine NaN-Koordinaten im SVG (Konsolenfehler)
  const m = obliqueModel();
  m.nodes.push({ id: 3, x: 0, z: 0, name: '' });
  m.bars.push({ id: 3, a: 3, b: 0, name: '' });
  const r = solveTruss(m);
  const bad = [320, 900, 1400].flatMap((w) => [{}, { showNames: true }].map((opt) => drawFigure(m, r, { width: w, ...opt }).svg)).filter((svg) => /="[^"]*NaN/.test(svg));
  checks.push({ ok: r.status === 'invalid' && !bad.length, text: 'RE-7: Stab der Länge 0 (Knoten aufeinander): Skizze ohne NaN-Koordinaten (Bezugslinie fw-leader)' });
  // ZE-12: Im Skizzenfenster tritt Unbeteiligtes zurück – das Blatt der Papierstile nicht (sonst dunkel unlesbar)
  const el = (tag, cls, ref) => {
    const set = new Set(cls);
    return { tagName: tag, classList: { contains: (c) => set.has(c), add: (c) => set.add(c) }, getAttribute: (k) => (k === 'data-ref' ? ref || null : null), set };
  };
  const paper = el('rect', ['fw-paper-bg']);
  const bar = el('g', ['fw-bar'], 'S:7');
  const node = el('g', ['fw-node'], 'K:2');
  fadePeek({ querySelectorAll: () => [], children: [paper, bar, node] }, new Set(['K:2']), null);
  checks.push({ ok: !paper.set.has('peek-faded') && bar.set.has('peek-faded') && !node.set.has('peek-faded'),
    text: 'ZE-12: Skizzenfenster schwächt das Papier der Papierstile nicht ab (Stab ohne Bezug wird abgeschwächt)' });
  // ZE-7: Cremonaplan – deckungsgleiche Stablinien (Ober-/Untergurt) liegen nicht mehr ganz übereinander
  const segsOf = (svg) => [...svg.matchAll(/<g class="(ff-zug|ff-druck|ff-null)"[^>]*data-ref="(A:\d+)"[^>]*>\s*<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)]
    .map((g) => ({ ref: g[2], x1: +g[3], y1: +g[4], x2: +g[5], y2: +g[6] }));
  const shared = (a, b) => {
    const dx = a.x2 - a.x1;
    const dy = a.y2 - a.y1;
    const len = Math.hypot(dx, dy);
    const dist = (x, y) => Math.abs(dx * (y - a.y1) - dy * (x - a.x1)) / len;
    if (!(len > 0.5) || dist(b.x1, b.y1) > 1 || dist(b.x2, b.y2) > 1) return 0;
    const t = (x, y) => (dx * (x - a.x1) + dy * (y - a.y1)) / len;
    return Math.min(len, Math.max(t(b.x1, b.y1), t(b.x2, b.y2))) - Math.max(0, Math.min(t(b.x1, b.y1), t(b.x2, b.y2)));
  };
  let covered = 0;
  let lines = 0;
  for (const id of ['trapez', 'fachwerk1', 'la2-a2']) {
    const model = example(id);
    const plan = cremonaPlan(model, solveTruss(model));
    const list = segsOf(drawCremona(plan, { width: 900 }).svg);
    lines += list.length;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (shared(list[i], list[j]) > 2) covered++;
  }
  checks.push({ ok: lines > 30 && covered === 0, text: `ZE-7: Cremonaplan Trapez, Trapezträger oben gelagert, la2-a2: keine Stablinie liegt auf einer anderen (${covered} von ${lines})` });
  // ZE-6: Druck mit Cremonaplan – Lageplan und Plan zusammen nicht höher als eine A4-Seite (vorher bis 1055 px)
  const tall = [];
  let fitted = 0;
  for (const ex of EXAMPLES) {
    const model = clone(ex.model);
    const result = solveTruss(model);
    const plan = result.ok ? cremonaPlan(model, result) : null;
    if (!plan || !plan.ok) continue;
    const opts = { width: PRINT_WIDTH, maxHeight: PRINT_CREMONA_H, decimals: 2 };
    const h = svgHeight(fitHeight((o) => drawCremona(plan, o), opts, PRINT_CREMONA_TOTAL));
    if (h > PRINT_CREMONA_TOTAL) tall.push(`${ex.id} ${h}`);
    if (opts.maxHeight < PRINT_CREMONA_H) fitted++;
  }
  checks.push({ ok: !tall.length && fitted >= 5, text: `ZE-6: Druck – Cremonaplan aller Beispiele höchstens ${PRINT_CREMONA_TOTAL} px hoch (${fitted} verkleinert)${tall.length ? `; zu hoch: ${tall.join(', ')}` : ''}` });
  // UI-1: Urteil im Kopf bricht am Handy um (css/fachwerker.css), die Zählformel bleibt beisammen
  const st = statusHtml('Statisch bestimmt und stabil: s + r = 11 + 3 = 14 = 2·k = 14');
  checks.push({ ok: st === 'Statisch bestimmt und stabil: <span class="fw-formula">s + r = 11 + 3 = 14 = 2·k = 14</span>' && statusHtml('Noch keine Lager') === 'Noch keine Lager' && statusHtml('a: <b>') === 'a: &lt;b&gt;',
    text: 'UI-1: Zustandssatz im Kopf – Formel nach dem Doppelpunkt als Einheit (fw-formula), Text maskiert' });
  // ZE-2/ZE-3: Skizze am Handy – Beschriftung mindestens 11 px (ohne Indizes), schmal ab 240 statt 320 gezeichnet (keine
  // Verkleinerung bei 320 px oder grosser Schrift), Legende auch dann; Schrift wächst mit dem Zoom
  const smallest = (svg) => Math.min(...[...svg.matchAll(/<text[^>]*font-size="([\d.]+)"/g)].map((g) => Number(g[1])));
  const tr = example('trapez');
  const rt = solveTruss(tr);
  const narrowSvg = drawFigure(tr, rt, { width: 266 }).svg;
  const zoomSvg = drawFigure(tr, rt, { width: 296, fontScale: 1.5 }).svg;
  const vb = (svg) => Number((/viewBox="0 0 ([\d.]+)/.exec(svg) || [])[1]);
  const smallOk = EXAMPLES.filter((ex) => ex.model.bars.length).every((ex) => {
    const model = clone(ex.model);
    return smallest(drawFigure(model, solveTruss(model), { width: 343 }).svg) >= 11;
  });
  checks.push({ ok: smallOk && smallest(narrowSvg) >= 11 && vb(narrowSvg) === 266 && /fw-fig-legend/.test(narrowSvg) && /fw-fig-legend/.test(zoomSvg) && smallest(zoomSvg) >= 12,
    text: 'ZE-2/ZE-3: Skizze am Handy (343 und 266 px, alle Beispiele) mindestens 11 px, Legende auch bei 266 px und 150 %; bei 150 % ≥ 12 px (Achsen x, z)' });
  // Abnahme Runde 2: Skizze am Handy fällt nicht zu einem Punkt zusammen (Zweistab zwischen zwei Wänden bei 320 px:
  // Lager, Lagerkräfte und Masse belegten die ganze Breite, Knoten 1 px auseinander) – angezeigte Grösse des Fachwerks
  const shownSpan = (svg) => {
    const vbW = vb(svg);
    const pts = [...svg.matchAll(/<circle class="fw-node[^"]*" data-ref="[^"]*" cx="([-\d.]+)" cy="([-\d.]+)"/g)].map((g) => [Number(g[1]), Number(g[2])]);
    const span = Math.max(Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])));
    return (span * 266) / vbW;
  };
  const tiny = [];
  for (const ex of EXAMPLES) {
    if (ex.model.nodes.length < 2 || !ex.model.bars.length) continue;
    for (const fontScale of [1, 1.5]) {
      const model = clone(ex.model);
      const px = shownSpan(drawFigure(model, solveTruss(model), { width: 266, fontScale }).svg);
      if (!(px >= 40)) tiny.push(`${ex.id} ${fontScale * 100} %: ${px.toFixed(1)} px`);
    }
  }
  checks.push({ ok: !tiny.length, text: `Abnahme Runde 2: Skizze bei 266 px (Handy 320 px), Schrift 100 und 150 % – Fachwerk aller Beispiele mindestens 40 px gross${tiny.length ? ` – ${tiny.join(', ')}` : ''}` });
  // ZE-15: Kacheln „Andere Reihenfolge“ am Handy (143 × 103) – keine Beschriftung oben oder unten aus dem Bild
  const cut = [];
  for (const id of ['strukturtest', 'pruefung2-a1']) {
    const model = example(id);
    const result = solveTruss(model);
    const pv = polygonVariants(model, result, 4, { clockwise: true });
    for (const order of [null, ...pv.variants.map((v) => v.keys)]) {
      const svg = drawPolygonThumb(forcePolygon(model, result, 4, { clockwise: true, order }), { width: 143, height: 103 }).svg;
      for (const g of svg.matchAll(/<text x="[-\d.]+" y="([-\d.]+)"/g)) if (Number(g[1]) - 8.5 < 0 || Number(g[1]) + 2 > 103) cut.push(`${id} ${g[1]}`);
    }
  }
  checks.push({ ok: !cut.length, text: `ZE-15: Kacheln „Andere Reihenfolge“ (strukturtest, pruefung2-a1, Knoten 4, 143 px): Beschriftung ganz im Bild${cut.length ? ` – ${cut.join(', ')}` : ''}` });
  // ZE-14: Handy – die senkrechte Masslinie läuft durch keine Lagerkraft-Beschriftung (pruefung2-a1 und alle Beispiele)
  const crossing = [];
  for (const ex of EXAMPLES) {
    const model = clone(ex.model);
    const svg = drawFigure(model, solveTruss(model), { width: 321 }).svg;
    const vertical = [...svg.matchAll(/<line class="dim-line" x1="([\d.]+)" y1="([\d.]+)" x2="\1" y2="([\d.]+)"/g)].map((g) => ({ x: Number(g[1]), y1: Math.min(Number(g[2]), Number(g[3])), y2: Math.max(Number(g[2]), Number(g[3])) }));
    for (const g of svg.matchAll(/<g class="lbl fw-reaction[^>]*><text x="([\d.]+)" y="([\d.]+)" text-anchor="middle" font-size="([\d.]+)"[^>]*>(.*?)<\/text>/g)) {
      const size = Number(g[3]);
      const half = (g[4].replace(/<[^>]+>/g, '').length * size * 0.56) / 2;
      const x = Number(g[1]);
      const y = Number(g[2]);
      if (vertical.some((l) => l.x > x - half && l.x < x + half && l.y2 > y - size && l.y1 < y + 2)) crossing.push(ex.id);
    }
  }
  checks.push({ ok: !crossing.length, text: `ZE-14: Handy (321 px), alle Beispiele: Höhenmass läuft durch keine Lagerkraft${crossing.length ? ` – ${crossing.join(', ')}` : ''}` });
  // ZE-1: Freischnitt-Skizzen im Lösungsweg – α/β und Stab-/Lastnamen liegen nicht übereinander (geschätzte Kästen)
  const fbdOverlaps = (html) => {
    const out = [];
    for (const svg of html.match(/<svg class="fw-node-fbd"[\s\S]*?<\/svg>/g) || []) {
      const boxes = [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)"[^>]*>([\s\S]*?)<\/text>/g)].map((g) => {
        const text = g[4].replace(/<tspan[^>]*font-size="9"[^>]*>[^<]*<\/tspan>/g, 'x').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, 'x');
        const w = text.length * 6.4;
        const x = Number(g[1]);
        const left = g[3] === 'start' ? x : g[3] === 'end' ? x - w : x - w / 2;
        return { text, x1: left, x2: left + w, y1: Number(g[2]) - 9, y2: Number(g[2]) + 1 };
      });
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          const A = boxes[a];
          const B = boxes[b];
          if (Math.min(A.x2, B.x2) - Math.max(A.x1, B.x1) > 2 && Math.min(A.y2, B.y2) - Math.max(A.y1, B.y1) > 2) out.push(`${A.text}/${B.text}`);
        }
      }
    }
    return out;
  };
  const fbdBad = [];
  for (const id of ['sichel-kurs', 'fachwerk3', 'strukturtest']) {
    const model = example(id);
    const result = solveTruss(model);
    const found = fbdOverlaps(renderSolution(model, result, planSolution(model, result, {}), { decimals: 2 }));
    if (found.length) fbdBad.push(`${id}: ${found.join(', ')}`);
  }
  checks.push({ ok: !fbdBad.length, text: `ZE-1: Freischnitt-Skizzen (sichel-kurs, fachwerk3, strukturtest) ohne übereinanderliegende Beschriftungen${fbdBad.length ? ` – ${fbdBad.join('; ')}` : ''}` });
  // Abnahme ZE: Winkelzeichen α/β … liegen nicht auf einer Linie (Stab, Pfeil, Bezugslinie, Bogen) – flache Winkel im
  // Sichelfachwerk und im Fachwerk mit Last nach oben; Linienlänge im Schriftbild des Zeichens (12 px Schrift)
  const onLine = (svg) => {
    const segs = [...svg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g)].map((g) => g.slice(1, 5).map(Number));
    for (const g of svg.matchAll(/<path d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)Z"/g)) {
      const p = g.slice(1, 7).map(Number);
      segs.push([p[0], p[1], p[2], p[3]], [p[2], p[3], p[4], p[5]], [p[4], p[5], p[0], p[1]]);
    }
    for (const g of svg.matchAll(/<path d="M([-\d.]+) ([-\d.]+)A([\d.]+) [\d.]+ 0 0 [01] ([-\d.]+) ([-\d.]+)"/g)) {
      const r = Number(g[3]);
      const a0 = Math.atan2(Number(g[2]), Number(g[1]));
      let d = Math.atan2(Number(g[5]), Number(g[4])) - a0;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      for (let i = 0; i < 24; i++) {
        const t0 = a0 + (d * i) / 24;
        const t1 = a0 + (d * (i + 1)) / 24;
        segs.push([r * Math.cos(t0), r * Math.sin(t0), r * Math.cos(t1), r * Math.sin(t1)]);
      }
    }
    const out = [];
    for (const g of svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="middle" fill="currentColor" font-style="italic">([^<]*)<\/text>/g)) {
      const x = Number(g[1]);
      const y = Number(g[2]);
      const b = { x1: x - 3, x2: x + 3, y1: y - 8, y2: y + 1 }; // Schriftbild eines griechischen Buchstabens
      let len = 0;
      for (const [ax, ay, bx, by] of segs) {
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 4));
        for (let i = 0; i <= n; i++) {
          const px = ax + ((bx - ax) * i) / n;
          const py = ay + ((by - ay) * i) / n;
          if (px > b.x1 && px < b.x2 && py > b.y1 && py < b.y2) len += Math.hypot(bx - ax, by - ay) / n;
        }
      }
      if (len > 1) out.push(`${g[3]} ${len.toFixed(1)} px`);
    }
    return out;
  };
  const angleBad = [];
  let angleSketches = 0;
  for (const id of ['sichel', 'sichel-kurs', 'fachwerk3', 'kap4-b11']) {
    if (!EXAMPLES.some((e) => e.id === id)) continue;
    const model = example(id);
    const result = solveTruss(model);
    for (const method of ['insert', 'cramer', 'ritter']) {
      const html = String(renderSolution(model, result, planSolution(model, result, {}), { decimals: 2, method, explain: true, nullCheck: true, lang: 'de' }));
      (html.match(/<svg class="fw-node-fbd"[\s\S]*?<\/svg>/g) || []).forEach((svg, i) => {
        angleSketches++;
        const found = onLine(svg);
        if (found.length) angleBad.push(`${id}/${method}#${i}: ${found.join(', ')}`);
      });
    }
  }
  checks.push({ ok: !angleBad.length && angleSketches >= 30, text: `Abnahme ZE: Winkelzeichen in ${angleSketches} Freischnitt-Skizzen (Sichel, Fachwerk mit Last nach oben, Turm; Einsetzen, Cramer, Ritter) nicht auf einer Linie${angleBad.length ? ` – ${angleBad.slice(0, 6).join('; ')}` : ''}` });
  // ZE-13: Teilmasse ergeben das Gesamtmass (eigene Beispiele: Achtelteilung, Drittel, Feld 0.5625)
  const sum = (texts) => texts.reduce((a, x) => a + Number(x.replace(/\u202f/g, '')), 0);
  const eighth = chainTexts(Array(6).fill(0.625));
  const third = chainTexts(Array(6).fill(10 / 6));
  const odd = chainTexts(Array(6).fill(0.5625));
  checks.push({ ok: eighth.parts.every((x) => x === '0.625') && eighth.total === '3.75', text: `ZE-13: 6 × 0.625 zeigt 0.625 und gesamt 3.75 – ${eighth.parts.join(' ')} / ${eighth.total}` });
  checks.push({ ok: Math.abs(sum(third.parts) - Number(third.total)) < 1e-9 && third.total === '10.00' && third.parts.every((x) => x === '1.67' || x === '1.66'), text: `ZE-13: Drittel – Teilmasse ergeben 10.00 (${third.parts.join(' ')})` });
  checks.push({ ok: Math.abs(sum(odd.parts) - Number(odd.total)) < 1e-9, text: `ZE-13: 6 × 0.5625 – Summe der Teilmasse = Gesamtmass ${odd.total} (${odd.parts.join(' ')})` });
  const plainChain = chainTexts([2.5, 2.5, 1.25]);
  checks.push({ ok: plainChain.parts.join(' ') === '2.50 2.50 1.25' && plainChain.total === '6.25', text: 'ZE-13: glatte Masse unverändert (2.50 2.50 1.25 / 6.25)' });
  // Längen ab 1000 m getrennt (Entscheid): Masskette, Stablänge in der Skizze und Längenspalte
  checks.push({ ok: groupLength('1250.00') === '1\u202f250.00' && groupLength('999.50') === '999.50' && groupLength('12500.125') === '12\u202f500.125', text: 'Tausendertrennung Längen: 1 250.00, 999.50 bleibt, 12 500.125' });
  const big = example('trapez');
  big.nodes.forEach((n) => { n.x *= 1000; n.z *= 1000; });
  const bigSvg = drawFigure(big, solveTruss(big), { width: 900, showLengths: true }).svg;
  const bigDims = [...bigSvg.matchAll(/data-dim="[xz]"[^>]*>(?:<[^>]+>)*([^<]+)</g)].map((g) => g[1]);
  checks.push({ ok: bigDims.length > 0 && bigDims.every((x) => !/\d{4}/.test(x)), text: `Tausendertrennung Längen: Masskette eines grossen Trägers getrennt – ${bigDims.slice(0, 3).join(', ')}` });
  checks.push({ ok: !/\d{4}/.test(forcesHtml(big, solveTruss(big), { decimals: 2 }).replace(/<[^>]+>/g, ' ').replace(/data-[^ ]+/g, '')), text: 'Tausendertrennung Längen: Kräftetabelle ohne ungetrennte vierstellige Zahl' });
  // TX-17: Meldungen schreiben Stabnamen mit Strich wie die Anzeige (O′1 statt O1')
  const sep = messageText({ code: 'ritterNoSeparation', params: { bars: ["D1", "O1'"] } });
  checks.push({ ok: sep.includes('D1, O′1') && !sep.includes("O1'"), text: `TX-17: Ritter-Meldung „${sep.slice(0, 40)}…“` });
  checks.push({ ok: shownName("U12''") === 'U′′12' && shownName("3'") === '3′' && shownName('S_1') === 'S_1', text: "TX-17: shownName – U12'' → U′′12, 3' → 3′, S_1 bleibt" });
  // UI-17: Zählregel-Zeile nur grün, wenn statisch bestimmt
  const detLine = (m) => { const r = solveTruss(m); const h = renderSolution(m, r, planSolution(m, r, {}), { decimals: 2 }); const g = /<div class="sol-res[^"]*">[^]*?fw-sol-word/.exec(h); return g ? g[0].slice(0, 40) : ''; };
  const okLine = detLine(example('trapez'));
  const unstable = EXAMPLES.find((e) => { const r = solveTruss(clone(e.model)); return r.status === 'unstable'; });
  const badLine = unstable ? detLine(clone(unstable.model)) : '';
  checks.push({ ok: /class="sol-res"/.test(okLine) && /fw-res-open/.test(badLine), text: `UI-17: Zählregel grün bei bestimmt, in Textfarbe bei labil (${unstable ? unstable.id : 'kein labiles Beispiel'})` });
  // UI-13: „Auswählen“ trennt am Handy mit grosser Schrift an der Silbe (weiches Trennzeichen), nicht „Auswähle|n“
  checks.push({ ok: UI_TEXTS.toolSelect[0] === 'Aus\u00adwählen' && UI_TEXTS.toolSelect[1] === 'Select', text: 'UI-13: Werkzeug „Aus-wählen“ mit weichem Trennzeichen' });
  return { title: 'Prüfrunde 19.12: Skizze', checks };
}

// LE-9: Service Worker mit nachgestelltem Netz – hängt es, kommt die App nach dem Zeitlimit aus dem Speicher; antwortet
// es, kommt die Seite aus dem Netz und wird gespeichert; ganz offline sofort aus dem Speicher
async function readText(path) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}
async function swGroup() {
  const checks = [];
  const src = await readText('../sw.js');
  checks.push({ ok: /const NAV_TIMEOUT = 3000;/.test(src), text: 'LE-9: Zeitlimit für die Seite 3 s' });
  const run = async (network) => {
    const handlers = {};
    const stored = new Map([['./', { from: 'speicher' }]]);
    const cache = { match: async (key) => stored.get(typeof key === 'string' ? key : './') || null, put: async (key, value) => { stored.set(`neu:${key}`, value); }, addAll: async () => {} };
    const fakeSelf = { registration: { scope: 'https://x.test/fachwerker/' }, location: { origin: 'https://x.test' }, addEventListener: (type, fn) => { handlers[type] = fn; }, clients: { claim: async () => {}, matchAll: async () => [] }, skipWaiting: () => {} };
    const fakeCaches = { open: async () => cache, match: async () => null, keys: async () => [] };
    class FakeResponse { constructor(body, init) { this.body = body; this.status = init && init.status; } }
    const fakeFetch = () => network;
    new Function('self', 'caches', 'fetch', 'Response', src.replace('const NAV_TIMEOUT = 3000;', 'const NAV_TIMEOUT = 30;'))(fakeSelf, fakeCaches, fakeFetch, FakeResponse);
    let answer = null;
    const waits = [];
    handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/fachwerker/' }, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
    const t0 = Date.now();
    const response = await Promise.race([answer, new Promise((r) => setTimeout(() => r('zu spät'), 1000))]);
    return { response, ms: Date.now() - t0, stored, waits };
  };
  const hang = await run(new Promise(() => {}));
  checks.push({ ok: hang.response && hang.response.from === 'speicher' && hang.ms < 500, text: `LE-9: Netz hängt → nach dem Zeitlimit die gespeicherte App (${hang.ms} ms)` });
  const fresh = { ok: true, from: 'netz', clone() { return { from: 'netz-kopie' }; } };
  const online = await run(Promise.resolve(fresh));
  checks.push({ ok: online.response === fresh && online.stored.has('neu:./'), text: 'LE-9: Netz antwortet → Seite aus dem Netz, im Speicher erneuert' });
  const offline = await run(Promise.reject(new Error('offline')));
  checks.push({ ok: offline.response && offline.response.from === 'speicher' && offline.ms < 25, text: `LE-9: offline → sofort aus dem Speicher (${offline.ms} ms)` });
  let late;
  const slow = new Promise((r) => { late = r; });
  const lateRun = await run(slow);
  late(fresh);
  await Promise.all(lateRun.waits);
  checks.push({ ok: lateRun.response.from === 'speicher' && lateRun.stored.has('neu:./'), text: 'LE-9: späte Netzantwort wird nach dem Zeitlimit trotzdem gespeichert' });
  // LE-1: Knotenauswahl – ab LAZY_NODES Knoten zuerst nur die gewählte Option (der Rest beim ersten Gebrauch)
  const optModel = example('trapez');
  const lazy = nodeOptions(optModel.nodes[2].id, false, optModel);
  const full = nodeOptions(optModel.nodes[2].id, true, optModel);
  checks.push({ ok: LAZY_NODES === 30 && (lazy.match(/<option/g) || []).length === 1 && / selected>/.test(lazy) && (full.match(/<option/g) || []).length >= 2, text: `LE-1: Knotenauswahl verkürzt ${(lazy.match(/<option/g) || []).length} statt ${(full.match(/<option/g) || []).length} Optionen, gewählte bleibt gewählt` });
  return { title: 'Prüfrunde 19.12: Offline-Speicher und Leistung', checks };
}

export async function testGroups() {
  setLanguage('de', { store: false });
  const groups = [inputGroup(), textGroup(), zeroGroup(), storeGroup(), mechanismGroup(), figureGroup(), await swGroup()];
  setLanguage('de', { store: false });
  return groups;
}

