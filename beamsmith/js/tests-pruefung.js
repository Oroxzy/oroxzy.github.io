// Prüfrunde 12.12.2026 (BeamSmith Web perfektionieren): je bestätigtem Fund ein Test. Rechnet ohne Browser.
import shared from '../shared/i18n-en.js';
import app from './i18n-en.js';
import { t, useLang } from '../shared/i18n.js';
import { EXAMPLES, exampleTitleKeyOf, recentTitle } from './examples.js';
import { solve, internalForces } from './statik.js';
import { renderSolution, renderMessages, fieldMessage, mergeMessages, forceText, shownForce, shownSign } from './solution.js';
import { renderDesignHtml, defaultDesign } from './design-ui.js';
import { buildLibrary } from './bemessung.js';
import { PROFILES, SOURCES } from '../data/profiles.js';
import { tableDeflection } from './cursor-derive.js';

let library = null;
const tables = () => ({ library: library || (library = buildLibrary(PROFILES, SOURCES)) });

const DICTS = [shared, app];
const exampleOf = (id) => EXAMPLES.find((e) => e.id === id);

function solutionHtml(id, explain = true) {
  const example = exampleOf(id);
  const result = solve({ pivot: 'B', ...example.model });
  return renderSolution(result, internalForces(result), 2, { explain });
}

// Textstück ab einem Anfang bis zum Satzende (ohne Formeln)
function sentence(html, start) {
  const at = html.indexOf(start);
  if (at < 0) return '';
  const end = html.indexOf('</p>', at);
  return html.slice(at, end < 0 ? at + 200 : end);
}

// „Zuletzt“: Titel eines unveränderten Beispiels erscheint in der Sprache der Seite, ein eigener Titel bleibt
function recentTitleChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const example = exampleOf('zweifeld');
  try {
    useLang('de');
    const de = t(example.title);
    const key = exampleTitleKeyOf({ ...example.model, title: de }, example.id);
    add(key === example.title, `DE gespeichert: Schlüssel des Beispieltitels gemerkt („${key}“)`);
    useLang('en', ...DICTS);
    const en = t(example.title);
    add(en !== de && recentTitle({ title: de, exampleTitle: key }) === en, `Nach dem Wechsel auf EN: „${recentTitle({ title: de, exampleTitle: key })}“`);
    add(exampleTitleKeyOf({ ...example.model, title: en }, example.id) === example.title, 'EN gespeichert: derselbe Schlüssel');
    useLang('de');
    add(recentTitle({ title: en, exampleTitle: example.title }) === de, `Zurück auf DE: „${recentTitle({ title: en, exampleTitle: example.title })}“`);
    add(exampleTitleKeyOf({ ...example.model, title: 'Mein Träger' }, example.id) === null
      && recentTitle({ title: 'Mein Träger' }) === 'Mein Träger', 'Eigener Titel: kein Schlüssel, bleibt wie eingegeben');
    add(exampleTitleKeyOf({ ...example.model, title: de }, '') === null, 'Ohne Beispiel: kein Schlüssel');
  } finally {
    useLang('de');
  }
  return checks;
}

// Minuszeichen „−“ statt Bindestrich in Sätzen und Tabellen des Lösungswegs (Formeln setzt KaTeX selbst)
function minusSignChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const overhang = solutionHtml('ueberstand');
  const known = sentence(overhang, 'Nach ΣM ist');
  add(known.includes('= −10.00 kN') && !/= -\d/.test(known), `„Warum jetzt ΣV?“: ${known.replace(/<[^>]+>/g, '')}`);
  const continuous = solutionHtml('desktop-beispiel');
  const given = sentence(continuous, 'Bekannt:');
  add(given.includes('= −4.00 kNm') && !/= -\d/.test(given), `Hinweis „Bekannt“: ${given.replace(/<[^>]+>/g, '')}`);
  const list = sentence(continuous, 'Zuerst werden deshalb');
  add(list.includes('−4.00 kNm (Kragarm)'), 'Liste der bekannten Kragmomente mit „−“');
  const cells = EXAMPLES.flatMap((example) => {
    const html = solutionHtml(example.id, false);
    return (html.match(/<td class="num">[^<]*-\d[^<]*<\/td>/g) || []).map((cell) => `${example.id}: ${cell}`);
  });
  add(!cells.length, cells.length ? `Tabellen mit Bindestrich: ${cells.slice(0, 3).join(', ')}` : 'Tabellen (Schnittgrössen, Glieder der Momentensumme) aller Beispiele mit „−“');
  return checks;
}

// Texte der App: kein doppeltes Leerzeichen; Englisch: ein Wort für „Innenlager“ (interior support, wie die Bemessung)
function textChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const double = Object.entries(app).filter(([de, en]) => /\S {2,}\S/.test(de) || /\S {2,}\S/.test(en)).map(([de]) => de.slice(0, 60));
  add(!double.length, double.length ? `Doppelte Leerzeichen: ${double.join(' | ')}` : 'js/i18n-en.js: kein doppeltes Leerzeichen (DE und EN)');
  const inner = Object.values(app).filter((en) => /inner support/i.test(en));
  add(!inner.length, inner.length ? `„inner support“: ${inner.length}×` : 'Englisch: „interior support“ statt „inner support“');
  return checks;
}

// Meldungen: nennen Feld bzw. Lager und sagen, was zu tun ist; Familienwörter Lagerkräfte, waagrecht/senkrecht
function messageChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const base = {
    title: '', axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], beam: { E: 210000, I: 8360, A: 53.8 },
    supports: [{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }], loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }], pivot: 'B',
  };
  const text = (model) => {
    const result = solve(model);
    return `${result.error || ''} ${renderMessages(result)}`.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  };
  const noI = text({ ...base, beam: { E: 210000, I: null, A: 53.8 } });
  add(noI.includes('Träger: I fehlt') && noI.includes('Karte „Träger“'), `I leer: ${noI}`);
  const noEI = text({ ...base, beam: { E: null, I: null, A: 53.8 } });
  add(noEI.includes('Träger: E, I fehlen'), `E und I leer: ${noEI}`);
  const rollers = text({ ...base, supports: [{ type: 'rolle', x: 0 }, { type: 'rolle', x: 6 }] });
  add(rollers.includes('Ein Lager als Festlager wählen') && !/horizontal|Horizontal/.test(rollers), `Zwei Loslager: ${rollers}`);
  const pinned = text({ ...base, supports: [{ type: 'fest', x: 0 }, { type: 'fest', x: 6 }] });
  add(pinned.includes('waagrechten Lagerkräfte') && !/Reaktion|Horizontal/.test(pinned), `Zwei Festlager: ${pinned}`);
  const same = text({ ...base, supports: [{ type: 'fest', x: 0 }, { type: 'rolle', x: 0 }, { type: 'rolle', x: 6 }] });
  add(same.includes('eines verschieben oder löschen'), `Zwei Lager am selben Ort: ${same}`);
  const zero = text({ ...base, axis: [{ x: 0, z: 0 }, { x: 0, z: 0 }] });
  add(zero.includes('ungültig'), `Trägerlänge 0: ${zero}`);
  // Jeder Text der App steht im Wörterbuch (tools/i18n-check.mjs): was dort fehlt, zeigt die App auch nicht
  const keys = Object.keys(app).join('\n');
  for (const [old, why] of [['Stützenfinder', 'Werkzeug der Desktop-App'], ['Familie, Güte', 'Felder heissen Profilreihe, Stahlsorte'],
    ['Holzklasse oder Kategorie', 'Holz hat kein Feld Kategorie'], ['vertikalen Reaktionen', 'Lagerkräfte, senkrecht'], ['Horizontalreaktionen', 'Lagerkräfte, waagrecht']]) {
    add(!keys.includes(old), `Kein „${old}“ mehr in den Meldungen (${why})`);
  }
  add(app.Verwendung === 'Application', 'Englisch: Feld „Verwendung“ heisst „Application“ (nicht „Use“ neben dem Knopf „Use section“)');
  add(!Object.values(app).some((en) => en.includes('–,')), 'Englisch: keine deutsche Zeichensetzung „–,“');
  return checks;
}

// Lösungsweg „Erklärt“: Bezug klar, Mehrzahl bei zwei Einspannungen, M und Einspannmoment dem Betrag nach gleich
function solutionTextChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const cantilever = plain(solutionHtml('kragarm'));
  add(cantilever.includes('Diese Lagerkraft muss alle senkrechten Lasten') && !cantilever.includes('Es muss alle'), 'Kragarm: „Diese Lagerkraft muss …“ statt „Es muss …“');
  add(cantilever.includes('M betragsmässig gleich dem Einspannmoment'), 'Kragarm: M ist dem Betrag nach gleich dem Einspannmoment (M_A trägt ↻/↺)');
  const both = plain(solutionHtml('beidseitig', false));
  add(both.includes('An den Einspannungen springt M jeweils') && both.includes('An den eingespannten Trägerenden'), 'Beidseitig eingespannt: Mehrzahl');
  const one = plain(solutionHtml('kragarm', false));
  add(one.includes('An der Einspannung springt M um das Einspannmoment'), 'Eine Einspannung: Einzahl bleibt');
  return checks;
}

// Bemessung „Erklärt“: „Warum?“ auch beim Hänger (Stahl und Holz) und in Schritt 1, wenn kein Profil reicht
function designExplainChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const timber = { material: 'timber', category: 'Holz', family: '', grade: 'C24' };
  const model = (supports, loads, length = 6) => ({ title: '', axis: [{ x: 0, z: 0 }, { x: length, z: 0 }], beam: { E: 210000, I: 8360, A: 53.8 }, supports, loads, pivot: 'B' });
  const render = (m, tab, extra) => {
    const result = solve(m);
    const d = defaultDesign();
    d.tab = tab;
    Object.assign(tab === 'column' ? d.column : d.beam, extra);
    return renderDesignHtml(d, { result, forces: internalForces(result) }, { tables: tables(), model: m, explain: true });
  };
  const hanger = model([{ name: 'A', type: 'fest', x: 0, z: 2 }, { name: 'B', type: 'rolle', x: 6, z: null }], [{ kind: 'F', dir: 'down', value: 10, x: 3, name: '' }]);
  for (const [name, extra] of [['Stahl', {}], ['Holz', timber]]) {
    const steps = render(hanger, 'column', { source: 'support', support: 'A', gamma: 1.5, onlyFit: false, ...extra }).steps || '';
    add(steps.includes('Hänger an Lager A') && steps.includes('Warum Zug') && steps.includes('hängt an diesem Stab'), `Hänger ${name}: Schritt 1 mit „Warum Zug – und warum kein Knicken?“`);
  }
  const anchor = model([{ name: 'A', type: 'fest', x: 0, z: -2 }, { name: 'B', type: 'rolle', x: 6, z: null }], [{ kind: 'F', dir: 'down', value: 10, x: 8, name: '' }], 9);
  const anchorSteps = render(anchor, 'column', { source: 'support', support: 'A', gamma: 1.5, onlyFit: false }).steps || '';
  add(anchorSteps.includes('Zugstab an Lager A') && anchorSteps.includes('würde der Träger dort abheben'), 'Zugstab: Erklärung wie bisher (Träger würde abheben)');
  const heavy = model([{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], [{ kind: 'q', dir: 'down', value: 50000, x1: 0, x2: 6, name: '' }]);
  for (const [name, extra] of [['Stahl', { family: 'IPE', grade: 'S235' }], ['Holz', timber]]) {
    const out = render(heavy, 'beam', extra);
    add(out.top.includes('Kein Profil reicht') && (out.steps || '').includes('Welche Schnittgrössen sind massgebend?'), `Träger ${name}, kein Profil reicht: Schritt 1 mit „Warum?“`);
  }
  return checks;
}

// Eigengewicht des Profils: in M_d mindestens mit γ_G = 1.35, auch bei γ_F = 1 (Lasten schon Bemessungswerte);
// die Durchbiegung bleibt charakteristisch (Prüfrunde 12.12., beide Prüfer: vorher g_k · 1.0)
function selfWeightGammaChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const plainText = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const run = (L, q, gamma, profile = '') => {
    const m = { title: '', axis: [{ x: 0, z: 0 }, { x: L, z: 0 }], beam: { E: 210000, I: 8360, A: 53.8 }, supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: L }], loads: [{ kind: 'q', dir: 'down', value: q, x1: 0, x2: L, name: '' }], pivot: 'B' };
    const result = solve(m);
    const d = defaultDesign();
    d.tab = 'beam';
    Object.assign(d.beam, { family: 'IPE', grade: 'S235', selfWeight: true, gamma, onlyFit: false, profile });
    return renderDesignHtml(d, { result, forces: internalForces(result) }, { tables: tables(), model: m, explain: true });
  };
  const md = (out) => { const hit = String(out.steps || '').match(/M_d = [^\n]*?([\d.]+)\\,\\text\{kNm\}/); return hit ? Number(hit[1]) : NaN; };
  // einfeld-q: q = 10 kN/m, L = 6 m, IPE 200 (g_k = 0.224 kN/m): M_d = (10 + 1.35 · 0.224) · 36 / 8
  const ipe200 = run(6, 10, null, 'IPE 200|S235');
  const g200 = 0.224; // g_k von IPE 200 auf drei Stellen; Toleranz 0.05 kNm (γ_G statt 1.0 macht 0.35 kNm aus)
  add(Math.abs(md(ipe200) - (10 + 1.35 * g200) * 36 / 8) < 0.05, `γ_F leer, IPE 200: M_d = (10 + 1.35 · g_k) · L²/8 = ${((10 + 1.35 * g200) * 36 / 8).toFixed(2)} kNm (App ${md(ipe200)})`);
  add(plainText(ipe200.steps).includes('zählt das Eigengewicht mit γ G = 1.35') && plainText(ipe200.top).includes('Eigengewicht γ G = 1.35'), 'γ_F leer: Lösungsweg und Liste nennen γ_G = 1.35 für das Eigengewicht');
  const gamma15 = run(6, 10, 1.5, 'IPE 200|S235');
  add(Math.abs(md(gamma15) - 1.5 * (10 + g200) * 36 / 8) < 0.05 && !plainText(gamma15.steps).includes('zählt das Eigengewicht mit'), `γ_F = 1.5: Eigengewicht wie bisher mit γ_F (M_d = ${(1.5 * (10 + g200) * 36 / 8).toFixed(2)} kNm, App ${md(gamma15)})`);
  // Durchbiegung charakteristisch: w gleich wie mit γ_F = 1.5 (dort g_k im System)
  const w = (out) => { const hit = plainText(out.steps).match(/w max = ([\d.]+)/) || plainText(out.steps).match(/w = ([\d.]+) mm/); return hit ? hit[1] : null; };
  add(w(ipe200) !== null && w(ipe200) === w(gamma15), `Durchbiegung mit g_k, unabhängig von γ_G (${w(ipe200)} mm = ${w(gamma15)} mm)`);
  // Fall von Prüfer B: L = 10 m, q = 2.05 kN/m: IPE 160 reicht mit γ_G · g_k nicht mehr (102 %)
  const auto = plainText(run(10, 2.05, null).top);
  add(!/IPE 160 · S235 automatisch gewählt/.test(auto) && /IPE 180 · S235 automatisch gewählt/.test(auto), 'L = 10 m, q = 2.05 kN/m, γ_F leer: IPE 180 statt IPE 160 (mit 1.35 · g_k 102 %)');
  return checks;
}

// Einheitenfaktor sichtbar: E · I = E N/mm² · I cm⁴ = E · I · 10⁻⁵ kNm² (alle Beispiele, Prüfrunde 12.12.)
function unitFactorChecks() {
  const bad = [];
  for (const ex of EXAMPLES) {
    const result = solve(ex.model);
    const html = String(renderSolution(result, result.ok ? internalForces(result) : null, 2, 'exam'));
    const hit = html.match(/E \\cdot I = ([\d\\,]+)\\,\\text\{N\/mm\}\^\{2\}\\text\{\} \\cdot ([\d\\,]+)\\,\\text\{cm\}\^\{4\}\\text\{\} = [\d\\,]+ \\cdot [\d\\,]+ \\cdot 10\^\{-5\}\\,\\text\{kNm\}\^\{2\}\\text\{\} (=|\\approx) (\d+(?:\\,\d{3})*)/);
    if (!hit) { bad.push(`${ex.id}: Zeile fehlt`); continue; }
    const num = (x) => Number(x.replace(/\\,/g, ''));
    const calc = num(hit[1]) * num(hit[2]) * 1e-5;
    if ((hit[3] === '=') !== (Math.round(calc) === num(hit[4]))) bad.push(`${ex.id}: ${hit[3]} passt nicht (${calc} gegen ${hit[4]})`);
  }
  return [{ ok: bad.length === 0, text: `E · I mit sichtbarem Faktor 10⁻⁵ und passendem „=“/„≈“ in allen ${EXAMPLES.length} Beispielen${bad.length ? `: ${bad.join('; ')}` : ''}` }];
}

// Rechnung, Einzelfunde (Prüfrunde 12.12., dritter Prüfer): V_max/V_min nur auf dem Träger, keine
// Einfeldträger-Formel am Kragarm, ✓ und „passen“ mit Querdruck bei vorgegebenem l_A
function calcSingleChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const forcesOf = (id) => { const m = EXAMPLES.find((e) => e.id === id).model; const r = solve(m); return { m, r, f: internalForces(r) }; };
  const k = forcesOf('kragarm');
  add(Math.abs(k.f.vMax.v - 20) < 1e-6 && Math.abs(k.f.vMin.v - 20) < 1e-6, `kragarm (F = 20 kN am freien Ende): V_max = V_min = 20.00 kN (App ${k.f.vMax.v.toFixed(2)} / ${k.f.vMin.v.toFixed(2)})`);
  const kr = forcesOf('kragarm-rechts');
  add(Math.abs(kr.f.vMax.v + 20) < 1e-6 && Math.abs(kr.f.vMin.v + 20) < 1e-6, `kragarm-rechts: V_max = V_min = −20.00 kN (App ${kr.f.vMax.v.toFixed(2)} / ${kr.f.vMin.v.toFixed(2)})`);
  const kq = forcesOf('kragarm-q');
  add(Math.abs(kq.f.vMax.v - 60) < 1e-6 && Math.abs(kq.f.vMin.v) < 1e-6, 'kragarm-q: V_max = 60.00 kN, V_min = 0.00 kN (am freien Ende wirklich 0)');
  const ef = forcesOf('einfeld-f');
  add(Math.abs(ef.f.vMax.v - 13.333) < 0.01 && Math.abs(ef.f.vMin.v + 6.667) < 0.01, 'einfeld-f unverändert: V_max = 13.33 kN, V_min = −6.67 kN');
  // Kragarm mit Gleichlast: bei x = 1.06 m fiel die Einfeldträger-Formel mit der Kragarm-Formel zusammen
  const part = { kind: 'q', item: kq.r.resolved ? (kq.r.resolved.qloads || [])[0] : null };
  const supportsX = kq.r.reactions.map((r) => r.x);
  add(part.item && tableDeflection(part, 1.06, kq.f, supportsX, 17556, 2) === null && tableDeflection(part, 1.06, kq.f, supportsX, 17556, 2, true) === null, 'kragarm-q: keine Einfeldträger-Tabellenformel (ein Lager, Einspannung)');
  // Holz mit l_A = 200 mm (einfeld-q, GL24h, γ_F 1.5): Liste ✕ 118 % wie oben, 142 von 224 passen
  const eq = forcesOf('einfeld-q');
  const d = defaultDesign();
  d.tab = 'beam';
  Object.assign(d.beam, { material: 'timber', category: 'Holz', family: '', grade: 'GL24h', gamma: 1.5, onlyFit: false, lA: 200 });
  const top = String(renderDesignHtml(d, { result: eq.r, forces: eq.f }, { tables: tables(), model: eq.m }).top || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  add(/100 x 520 ✕ 118 %/.test(top) && /142 von 224 passen/.test(top), `Holz l_A = 200 mm: „100 x 520 ✕ 118 %“ und „142 von 224 passen“ (${(top.match(/\d+ von \d+ passen/) || ['–'])[0]})`);
  // Kippen: im Kopf jeder Stufe sichtbar, dass es nicht nachgewiesen ist (Holz hochkant, Stahl I/H und U um y)
  const head = (beam) => {
    const dd = defaultDesign();
    dd.tab = 'beam';
    Object.assign(dd.beam, beam);
    return String(renderDesignHtml(dd, { result: eq.r, forces: eq.f }, { tables: tables(), model: eq.m }).top || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
  const timberHead = head({ material: 'timber', category: 'Holz', family: '', grade: 'GL24h', gamma: 1.5 });
  add(/100\/520/.test(timberHead) && timberHead.includes('Kippen nicht untersucht: Druckrand seitlich gehalten angenommen'), 'Holz GL24h 100/520 (h/b = 5.2): Kopf sagt „Kippen nicht untersucht: Druckrand seitlich gehalten angenommen“');
  const steelHead = head({ material: 'steel', gamma: 1.5 });
  add(/IPE/.test(steelHead) && steelHead.includes('Kippen nicht untersucht: Druckgurt seitlich gehalten angenommen'), `Stahl IPE um y: Kopf sagt „Kippen nicht untersucht: Druckgurt seitlich gehalten angenommen“ (${(steelHead.match(/IPE \d+/) || ['–'])[0]})`);
  const zHead = head({ material: 'steel', gamma: 1.5, axis: 'z' });
  add(/IPE \d+/.test(zHead) && !zHead.includes('Kippen nicht untersucht'), `Stahl um z (schwache Achse): kein Kippen-Hinweis (${zHead.slice(0, 40)})`);
  return checks;
}

// Abnahme 1 (Prüfrunde 12.12.): Meldungen nennen den getippten Wert und was zu tun ist; eine ungültige Last fehlt
// nicht still; Sammelmeldungen wie am Feld; Bemessung nennt die nicht untersuchte feldweise Laststellung
function abnahmeChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const cases = [
    ['Lager B: x ist keine gültige Zahl.', 'abc', 'm', 'Lager B: x ist keine gültige Zahl: „abc“ – Zahl in m eingeben.'],
    ['Trägerlänge L fehlt.', '  ', 'm', 'Trägerlänge L fehlt – Zahl in m eingeben.'],
    ['I (Trägheitsmoment) ist keine gültige Zahl.', '8360 mm4', 'cm⁴', 'I (Trägheitsmoment) ist keine gültige Zahl (Einheit passt nicht: erwartet cm⁴).'],
    ['F1: Wert ist keine gültige Zahl.', '10 kN/m', 'kN', 'F1: Wert ist keine gültige Zahl (Einheit passt nicht: erwartet kN).'],
    ['Trägerlänge L muss grösser als 0 sein.', '0', 'm', 'Trägerlänge L muss grösser als 0 sein.'],
    ['F1: Wert ist keine gültige Zahl.', null, 'kN', 'F1: Wert ist keine gültige Zahl.'],
  ];
  for (const [text, raw, unit, want] of cases) {
    const got = fieldMessage(text, raw, unit);
    add(got === want, `Meldung am Feld mit Wert und Handlung: „${raw ?? '(kein Feld)'}“ → ${got}`);
  }
  const base = {
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], beam: { E: 210000, I: 8360, A: 53.8 }, pivot: 'B',
    supports: [{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }],
  };
  // Einfeld 6 m, F1 ungültig, q1 = 5 kN/m von 1 bis 4 m: gerechnet wird nur mit q1 – oben steht das
  const r1 = solve({ ...base, loads: [{ kind: 'F', dir: 'down', value: NaN, x: 3, z: null, name: '' }, { kind: 'q', dir: 'down', value: 5, x1: 1, x2: 4, name: '' }] });
  const fieldText = 'F1: Wert ist keine gültige Zahl: „abc“ – Zahl in kN eingeben.';
  const m1 = mergeMessages(r1, [{ level: 'error', table: 'load', index: 0, field: 'value', text: fieldText }], ['F1', 'q1']);
  add(m1.warnings.includes(`${fieldText} Die Last wird nicht berücksichtigt.`) && !m1.warnings.some((w) => w.includes('Wert oder Position fehlt')), `F1 ungültig: oben „… Die Last wird nicht berücksichtigt.“ (${m1.warnings.join(' | ')})`);
  // Wert am Ende ungültig: gleichmässig gerechnet (A_z 8.75 wie ohne Wert am Ende) – die Meldung steht auch oben
  const r2 = solve({ ...base, loads: [{ kind: 'q', dir: 'down', value: 5, value2: NaN, x1: 1, x2: 4, name: '' }] });
  const endText = 'q1: Wert am Ende „abc“ ist keine gültige Zahl – gerechnet wird gleichmässig mit dem Wert am Anfang. Zahl in kN/m eingeben oder leer lassen.';
  const m2 = mergeMessages(r2, [{ level: 'error', table: 'load', index: 0, field: 'value2', text: endText }], ['q1']);
  add(Math.abs(r2.reactions[0].Rz - 8.75) < 1e-9 && m2.warnings.includes(endText), `q1 Wert am Ende ungültig: A_z = ${r2.reactions[0].Rz.toFixed(2)} kN (gleichmässig), Meldung oben`);
  // I mit falscher Einheit: oben die Meldung des Felds statt „I fehlt oder ist nicht grösser als 0“
  const r3 = solve({ ...base, beam: { E: 210000, I: NaN, A: 53.8 }, loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }] });
  const iText = 'I (Trägheitsmoment) ist keine gültige Zahl (Einheit passt nicht: erwartet cm⁴).';
  const m3 = mergeMessages(r3, [{ level: 'error', table: 'beam', index: 'section', field: 'I', text: iText }], ['F1']);
  add(!r3.ok && m3.error === iText, `I = „8360 mm4“: oben „${m3.error}“`);
  // Streckenlast ohne Länge: Feld und statik.js gleicher Wortlaut, oben nur einmal
  const r4 = solve({ ...base, loads: [{ kind: 'q', dir: 'down', value: 5, x1: 4, x2: 4, name: '' }] });
  const zeroText = 'q1: Die Streckenlast hat keine Länge und wird nicht berücksichtigt.';
  const m4 = mergeMessages(r4, [{ level: 'warn', table: 'load', index: 0, field: 'x2', text: zeroText }], ['q1']);
  add(m4.warnings.filter((w) => w.includes('keine Länge')).length === 1, `q1 ohne Länge: oben einmal (${m4.warnings.join(' | ')})`);
  // Bemessung: Durchlaufträger und Überstand nennen die feldweise Laststellung, Einfeldträger und Kragarm nicht
  const note = 'Ungünstige feldweise Laststellung nicht untersucht';
  for (const [id, want] of [['zweifeld', true], ['dreifeld', true], ['ueberstand', true], ['einfeld-q', false], ['kragarm', false]]) {
    const m = EXAMPLES.find((e) => e.id === id).model;
    const r = solve(m);
    const d = defaultDesign();
    d.tab = 'beam';
    Object.assign(d.beam, { material: 'steel', gamma: 1.5 });
    const top = String(renderDesignHtml(d, { result: r, forces: internalForces(r) }, { tables: tables(), model: m }).top || '').replace(/<[^>]+>/g, ' ');
    add(top.includes(note) === want, `Bemessung ${id}: ${want ? 'nennt' : 'ohne'} „${note}“`);
  }
  // Erklärung beim Überfahren und Hebelarm-Plakette (app.js termInfo, drawLever): gegebene Werte ohne Rundungsverlust,
  // „=“ nur, wenn die gezeigten Zahlen genau aufgehen (wie StatiCulator)
  const q = { kind: 'q', q: 7.25, length: 4, force: 29 };
  add(shownForce(q, 1) === 29 && shownSign(shownForce(q, 1), '29.0') === '=', `q 7.25 kN/m · 4 m bei einer Dezimale: ${shownForce(q, 1)} = 29.0 (nicht 7.3 · 4.0 = 29.0)`);
  // vorher: „7.3 kN/m · 4.0 m = 29.0 kN“ – mit den gezeigten Zahlen 29.2, also „≈“; mit 7.25 geht es genau auf
  add(shownSign(7.3 * 4.0, '29.0') === '≈' && shownSign(7.25 * 4, '29.0') === '=' && shownSign(NaN, '1.00') === '≈', 'Zeichen: 7.3 · 4.0 → „≈ 29.0“, 7.25 · 4 → „= 29.0“');
  add(forceText({ kind: 'v', force: 23.85 }, 1) === '23.85' && shownSign(23.85 * 2.4, '57.2') === '=' && shownSign(23.9 * 2.4, '57.2') === '≈', `Einzellast 23.85 kN bei einer Dezimale: „${forceText({ kind: 'v', force: 23.85 }, 1)}“ (nicht 23.9), M = 23.85 · 2.4 = 57.2 kNm; mit 23.9 wäre es „≈“`);
  // Abnahme 2: Kragarm mit Einspannung links – M_max am freien Ende (x = l), nicht beim künstlichen Wert vor dem Trägeranfang
  for (const [id, mMin] of [['kragarm', -120], ['kragarm-q', -180]]) {
    const ex = EXAMPLES.find((e) => e.id === id);
    const f = internalForces(solve(ex.model));
    const end = Math.max(...ex.model.axis.map((p) => p.x));
    add(Math.abs(f.mMax.m) < 1e-9 && Math.abs(f.mMax.x - end) < 1e-9 && Math.abs(f.mMin.m - mMin) < 1e-6 && Math.abs(f.mMin.x) < 1e-9,
      `${id}: M_max = 0 bei x = ${end} (freies Ende), M_min = ${mMin} bei x = 0 – gefunden M_max bei x = ${f.mMax.x}, M_min = ${f.mMin.m.toFixed(2)} bei x = ${f.mMin.x}`);
  }
  {
    const ex = EXAMPLES.find((e) => e.id === 'kragarm-rechts');
    const f = ex ? internalForces(solve(ex.model)) : null;
    add(!f || (Math.abs(f.mMax.m) < 1e-9 && Math.abs(f.mMax.x) < 1e-9), `kragarm-rechts: M_max = 0 weiterhin am freien Ende x = 0 (${f ? f.mMax.x : '–'})`);
  }
  // Abnahme 2: „Kein Profil reicht“ ohne erfundene Auslastung (vorher fest 200 %)
  {
    const m = EXAMPLES.find((e) => e.id === 'einfeld-q').model;
    const r = solve(m);
    const d = defaultDesign();
    d.tab = 'beam';
    Object.assign(d.beam, { material: 'timber', category: 'Holz', family: '', grade: 'C24', gamma: 1.5 });
    const top = String(renderDesignHtml(d, { result: r, forces: internalForces(r) }, { tables: tables(), model: m }).top || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    add(top.includes('Kein Profil reicht') && !top.includes('200 %') && top.includes('– %'), `Holz C24, γF 1.5, Einfeldträger 10 kN/m: „Kein Profil reicht“ mit „– %“ statt erfundener 200 % (${top.slice(0, 90)})`);
  }
  add(app['kein Moment (Wirkungslinie durch den Drehpunkt)'] === 'no moment (line of action through the pivot point)', 'Hebelarm 0: „kein Moment (Wirkungslinie durch den Drehpunkt)“ statt „dreht gegen den Uhrzeigersinn → negativ“ (Englisch vorhanden)');
  return checks;
}

export function pruefungGroups() {
  return [
    { title: 'Prüfrunde 12.12.: „Zuletzt“ zeigt Beispieltitel in der Sprache der Seite', source: 'js/examples.js exampleTitleKeyOf, recentTitle; js/app.js rememberModel, renderRecent', checks: recentTitleChecks() },
    { title: 'Prüfrunde 12.12.: Minuszeichen im Lösungsweg', source: 'js/solution.js, js/solution-continuous.js (label statt fixed ausserhalb der Formeln)', checks: minusSignChecks() },
    { title: 'Prüfrunde 12.12.: Texte der App', source: 'js/i18n-en.js, js/design-ui.js', checks: textChecks() },
    { title: 'Prüfrunde 12.12.: Meldungen nennen Feld und was zu tun ist', source: 'js/statik.js, js/beam-core.js, js/app.js, js/design-ui.js', checks: messageChecks() },
    { title: 'Prüfrunde 12.12.: Sätze im Lösungsweg', source: 'js/solution.js, js/solution-continuous.js', checks: solutionTextChecks() },
    { title: 'Prüfrunde 12.12.: V-Extremwerte am Kragarm, Tabellenformel, Querdruck in der Profilliste', source: 'js/statik.js, js/cursor-derive.js, js/design-ui.js', checks: calcSingleChecks() },
    { title: 'Prüfrunde 12.12.: Einheitenfaktor in der Zeile E · I', source: 'js/solution.js deflectionBlock', checks: unitFactorChecks() },
    { title: 'Prüfrunde 12.12.: Eigengewicht des Profils mit γ_G = 1.35 (auch bei γ_F = 1)', source: 'js/design-ui.js GAMMA_G, selfWeightDemand', checks: selfWeightGammaChecks() },
    { title: 'Prüfrunde 12.12., Abnahme 1: Meldungen mit Wert und Handlung, ungültige Last, feldweise Laststellung', source: 'js/solution.js fieldMessage, mergeMessages, shownForce, shownSign; js/app.js checkInputs, topMessages, termInfo, drawLever; js/design-ui.js systemSegments', checks: abnahmeChecks() },
    { title: 'Prüfrunde 12.12.: Bemessung „Erklärt“ – „Warum?“ beim Hänger und ohne passendes Profil', source: 'js/design-ui.js explanation, beamResult', checks: designExplainChecks() },
  ];
}

// Leistung (Prüfrunde 12.12., nur im Browser): kein zweites volles update() beim Start, Vorladen der Module der
// dritten Runde und der Startschriften, keine unbenutzten Schriften im Offline-Speicher
export async function leistungChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const text = async (path) => (await fetch(path, { cache: 'no-store' })).text();
  const [html, sw, app] = await Promise.all([text('index.html'), text('sw.js'), text('js/app.js')]);
  add(/initZoom\(\$\('zoomControl'\), \(\) => \{ if \(zoomReady\) scheduleUpdate\(\); \}\)/.test(app) && /zoomReady = true;\s+update\(\);/.test(app),
    'Start: der Zoom-Rückruf plant erst nach dem ersten Zeichnen ein update() (vorher zweimal gerechnet, bei 512 Lasten +1.2 s)');
  for (const path of ['js/three-moment.js', 'js/solution-continuous.js', 'shared/self-check.js']) {
    add(new RegExp(`<link rel="modulepreload" href="${path.replace(/[.]/g, '\\.')}\\?v=\\d+">`).test(html), `index.html lädt ${path} vor (sonst erst in der dritten Runde angefragt)`);
  }
  add(sw.includes('<link rel="icon" href="data:,">') && /new Response\(html, \{ status: 200,/.test(sw) && /\.catch\(\(\) => new Response\('', \{ status: 504/.test(sw),
    'Service Worker offline: Ersatzseite mit Status 200 und leerem Icon, Dateien ohne Netz mit leerer Antwort 504 (vorher Fehler in der Konsole: status 503, favicon.ico, Uncaught Failed to fetch)');
  add(/if \(location\.hostname === 'oroxzy\.github\.io' && navigator\.onLine\) \{\s+const beacon/.test(html),
    'Besucherstatistik nur online laden (offline stand bei jedem Start ERR_INTERNET_DISCONNECTED in der Konsole)');
  for (const name of ['Main-Regular', 'Math-Italic', 'AMS-Regular', 'Caligraphic-Regular']) {
    add(html.includes(`<link rel="preload" as="font" type="font/woff2" crossorigin href="vendor/katex/fonts/KaTeX_${name}.woff2">`), `index.html lädt die Schrift KaTeX_${name} vor`);
  }
  const files = (sw.match(/const FILES = (\[[\s\S]*?\]);/) || [])[1] || '[]';
  const list = JSON.parse(files);
  const unused = list.filter((path) => /KaTeX_(Fraktur|Script|SansSerif|Typewriter)-/.test(path));
  add(list.length > 0 && unused.length === 0, `Offline-Speicher ohne unbenutzte KaTeX-Schriften (Fraktur, Script, SansSerif, Typewriter): ${unused.length ? unused.join(', ') : 'keine'}`);
  const needed = ['Main-Regular', 'Main-Bold', 'Math-Italic', 'AMS-Regular', 'Caligraphic-Regular', 'Size1-Regular'];
  add(needed.every((name) => list.includes(`./vendor/katex/fonts/KaTeX_${name}.woff2`)), `Offline-Speicher enthält die gebrauchten Schriften (${needed.join(', ')})`);
  return checks;
}
