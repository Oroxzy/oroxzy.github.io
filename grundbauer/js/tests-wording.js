// Tests: Wortlaut des Lösungswegs (Prüfrunde 26-12, zweiter Durchgang). Ein Wort und ein Zeichen je Grösse, Sätze, die
// früher falsch oder missverständlich waren, und die Herkunft fester Zahlen. Läuft ohne DOM.
import { EXAMPLES } from './examples.js';
import { compute, exampleModel, approxLine, modeDescription, wallHtml } from './app.js';
import { drawFigure } from './figure.js';
import { selfCheckTargets } from './self-check.js';
import { sanitizeModel, clone } from './model.js';
import { renderSolution } from './solution.js';
import { slopeSolution } from './solution-slope.js';
import { footingSolution } from './solution-footing.js';
import { termsFor, liftTex } from './terms.js';
import * as earth from './earth-pressure.js';
import * as sheet from './sheet-pile.js';
import * as wall from './retaining-wall.js';
import * as slope from './slope.js';
import * as footing from './footing.js';
import { MESSAGES as WALL_MESSAGES } from './messages-wall.js';
import { MESSAGES as SHEET_MESSAGES } from './messages-sheet.js';
import { photoTaskModel } from './photo-task.js';
import { soilHelp } from './soil-classes.js';
import { verdictOf } from './solution-ui.js';
import { setLanguage, lang } from './i18n.js';
import './solution-sheet.js';
import './solution-wall.js';

const MODULES = { earth, sheet, wall, slope, footing };
const check = (ok, text) => ({ ok: Boolean(ok), text });
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');

// Lösungsweg als HTML, ohne Skizzen
function solutionHtml(model, mode = 'explain') {
  const run = compute(model, MODULES);
  const opts = { mode, decimals: 2, start: 1, sketch: false };
  return model.mode === 'slope' ? slopeSolution(model, run.slope, opts).html
    : model.mode === 'footing' ? footingSolution(model, run.footing, opts).html
      : renderSolution(model, run.ep, { sheetPile: run.sheet, wall: run.wall }, { mode, decimals: 2, sketch: false });
}

// Lösungsweg als Text: Formeln als TeX, Indizes als „x_y“
export function solutionText(model, mode = 'explain') {
  return decode(solutionHtml(model, mode).replace(/<sub>([^<]*)<\/sub>/g, '_$1').replace(/<\/(?:p|div|li|td|th|h\d|summary)>/g, '\n').replace(/<[^>]+>/g, ''));
}

const example = (id, change = null) => {
  const model = clone(exampleModel(EXAMPLES.find((e) => e.id === id)));
  if (change) change(model);
  return sanitizeModel(model);
};
const inLang = (code, fn) => {
  const before = lang();
  setLanguage(code, { store: false });
  try { return fn(); } finally { setLanguage(before, { store: false }); }
};

// [Titel, Modell, Stufe, muss dastehen { de, en }, darf nicht dastehen { de, en }]
function sentenceChecks(rows) {
  const out = [];
  for (const [title, model, mode, has, not = {}] of rows) {
    for (const code of ['de', 'en']) {
      if (!has[code] && !not[code]) continue;
      const text = inLang(code, () => solutionText(typeof model === 'function' ? model() : model, mode));
      const missing = (has[code] || []).filter((s) => !text.includes(s));
      const wrong = (not[code] || []).filter((s) => text.includes(s));
      out.push(check(!missing.length && !wrong.length, `${title} (${code}, ${mode})${missing.length ? ` – fehlt: ${missing.join(' | ')}` : ''}${wrong.length ? ` – steht noch da: ${wrong.join(' | ')}` : ''}`));
    }
  }
  return out;
}

function earthGroup() {
  const checks = sentenceChecks([
    ['Teilschicht am Grundwasserspiegel', example('kohaesion-gws'), 'exam',
      { de: ['teilt Schicht 2 in 2.1 darüber und 2.2 darunter', 'h = 3.50 − 2.50 = 1.00 m', 'h = 6.00 − 3.50 = 2.50 m'], en: ['splits layer 2 into 2.1 above and 2.2 below', 'h = 3.50 − 2.50 = 1.00 m'] }, {}],
    ['Resultierende samt Wasser', example('kohaesion-gws'), 'explain', { de: ['E_{\\text{a,ges}} = '], en: ['E_{\\text{a,tot}} = '] }, { de: ['E_{\\text{a}} = '] }],
  ]);
  // Werte, die nebeneinander stehen, mit gleich vielen Nachkommastellen (2.790 neben 16.043; eine glatte Null bleibt 0.00)
  for (const id of ['start', 'kohaesion-gws', 'passiv', 'stuetzmauer-boeschung', 'spundwand-frei']) {
    const lines = solutionText(example(id), 'exam').split(/(?=\\sigma_\{|e_\{|e\^\{)/);
    const last = (x) => (x.match(/= (-?\d+\.\d+)\\,/g) || []).map((y) => y.replace(/[^\d.]/g, '')).pop();
    const names = lines.map((x) => ({ name: (x.match(/^[^=]*/) || [''])[0], value: last(x) })).filter((x) => x.value);
    const bad = [];
    for (let i = 0; i + 1 < names.length; i++) {
      const [a, b] = [names[i], names[i + 1]];
      if (!/oben\}/.test(a.name) || a.name.replace('oben', 'unten') !== b.name || !Number(a.value) || !Number(b.value)) continue;
      if (a.value.split('.')[1].length !== b.value.split('.')[1].length) bad.push(`${a.value} / ${b.value}`);
    }
    checks.push(check(!bad.length, `${id}: oben und unten gleich viele Stellen${bad.length ? ` – ${bad.join(', ')}` : ''}`));
  }
  const alpha = termsFor('earth').filter((t) => /^α/.test(t.sym)).map((t) => t.sym);
  checks.push(check(alpha.includes('α') && alpha.includes('α′') && !/α′/.test(termsFor('earth').find((t) => t.sym === 'α').text.de), `Begriffe: α und α′ einzeln (${alpha.join(', ')})`));
  return { title: 'Wortlaut Erddruck: Teilschichten und Zeichen', checks };
}

function slopeGroup() {
  const checks = sentenceChecks([
    ['Keil: G geht aus den gezeigten Zahlen auf', example('boeschung-lehm'), 'exam', { de: ['x_{\\text{Krone}} = \\dfrac{H}{\\tan\\theta} - L', '\\dfrac{4.884 \\cdot 6.00}{2}'], en: ['\\dfrac{4.884 \\cdot 6.00}{2}'] }, {}],
    ['F_erf mit zwei Stellen wie im Nachweis', example('boeschung-lehm'), 'exam', { de: ['F_erf = 1.30 (Eingabe)'], en: ['F_req = 1.30 (input)'] }, { de: ['F_erf = 1.3 (Eingabe)'] }],
    ['Nachweis sagt, dass das kleinere F∞ nicht zählt', example('boeschung-lehm'), 'exam', { de: ['F∞ zählt hier nicht: Bei Kohäsion ist es nur ein Überschlag'], en: ['F∞ does not count here'] }, {}],
    ['F∞ mit Kohäsion zählt nicht: nicht als Ergebnis unterstrichen', example('boeschung-lehm'), 'exam', { de: ['F_{\\infty} = F_c = 0.93'], en: [] }, { de: ['F_{\\infty} = F_c = \\underline'] }],
    ['Mittelpunkt und Radius als Ergebnis', example('boeschung-lehm'), 'exam', { de: ['\\qquad R = \\underline{\\underline{11.46'], en: [] }, {}],
    ['Lamelle ohne Auflast und Wasser: P und U an einer anderen mit Zahlen', example('boeschung-gws-auflast'), 'exam',
      { de: ['An dieser Lamelle gibt es weder Auflast noch Wasser.', 'P_{33} = q \\cdot b_{33}', 'u_{11} = \\gamma_w \\cdot h_{w,11}', 'U_{11} = u_{11} \\cdot b_{11}'], en: ['This slice has neither surcharge nor water.', 'u_{11} = \\gamma_w \\cdot h_{w,11}'] }, {}],
    ['Wasserdruck an der Beispiel-Lamelle aus h_w', example('boeschung-hangwasser'), 'exam', { de: ['u_{25} = \\gamma_w \\cdot h_{w,25} = '], en: ['u_{25} = \\gamma_w \\cdot h_{w,25} = '] }, {}],
    ['Zugriss: Grenze z_0 mit Zahlen', example('boeschung-weiche-schicht'), 'exam', { de: ['z_0 = \\mathord{\\dfrac{2 \\cdot 8}{19.5 \\cdot \\tan(45^\\circ - 32^\\circ/2)}} = 1.48'], en: ['z_0 = '] }, {}],
    ['Abtastung nennt die massgebende Neigung', example('boeschung-lehm'), 'explain', { de: ['θ [°]', '23.37'], en: [] }, {}],
  ]);
  const text = solutionText(example('boeschung-lehm'));
  const scan = text.slice(text.indexOf('θ [°]')).split('\n').slice(0, 16);
  checks.push(check(scan.includes('23.37'), `Abtastung: 23.37° ist eine Spalte (${scan.slice(6, 10).join(' · ')})`));
  const F = solutionText(example('boeschung-lehm', (m) => m.layers.forEach((l) => { l.c = 0; l.phi = 42; })), 'exam').match(/F_\{\\infty\} = [^\n]*/g) || [];
  checks.push(check(F.some((x) => x.includes('\\underline')), `F∞ ohne Kohäsion zählt: als Ergebnis unterstrichen (${F[0]})`));
  const thin = solutionText(example('boeschung-weiche-schicht'), 'exam').split('\n');
  checks.push(check(thin.includes('0.004'), 'Schmalste Lamelle: Breite 0.004 statt 0.00'));
  return { title: 'Wortlaut Böschung: Zahlen gehen auf, Hervorhebung', checks };
}

function wallGroup() {
  const st = () => example('stuetzmauer');
  const key = () => example('stuetzmauer-sohle-nocke');
  const checks = sentenceChecks([
    ['Summe der gezeigten Zeilen weicht ab (8.610 / 8.611, 738.18 / 738.19): Hinweis zu den Rundungen', st, 'exam',
      { de: ['Die Summen sind mit den ungerundeten Werten gebildet'], en: ['The totals are formed with the unrounded values'] }, {}],
    ['Momententabelle sagt auch in „Prüfung“, dass mit ungerundeten Hebeln gerechnet ist', st, 'exam', { de: ['M ist mit den ungerundeten Kräften und Hebeln gerechnet.'], en: ['M is calculated with the unrounded forces and lever arms.'] }, {}],
    ['Geht jede Summe auf, steht kein solcher Hinweis', () => example('stuetzmauer-boeschung'), 'exam', { de: [], en: [] }, { de: ['mit den ungerundeten Werten gebildet'], en: ['with the unrounded values'] }],
    ['Erdwiderstand: Die passive Seite beginnt am Gelände vor der Mauer, nicht an der Fundamentsohle', st, 'explain',
      { de: ['beginnt am Gelände vor der Mauer (z = H)'], en: ['starts at the ground surface in front of the wall (z = H)'] }, { de: ['beginnt an der Sohle'], en: ['starts at excavation level'] }],
    ['K_ph: Die Wand schiebt den Erdkeil', st, 'explain', { de: ['Die Wand muss dafür einen grossen Erdkeil'], en: ['The wall has to push a large soil wedge'] }],
    ['Eigene passive Schichten heissen auch im Titel so', st, 'exam', { de: ['Erdwiderstandsbeiwert K_ph, passive Schicht 1', 'Erdwiderstand, passive Schicht 1'], en: ['passive layer 1'] }],
    ['Schwerpunktregel und Wichte des Betons stehen auch in „Prüfung“', st, 'exam',
      { de: ['Schwerpunkt: Rechteck in der Mitte. Dreieck: Mittelwert der drei Ecken', 'γ_Beton = 25 kN/m³'], en: ['Centroid: rectangle in the middle. Triangle: mean of its three corners', 'γ_concrete = 25 kN/m³'] }],
    ['Auflast auf der Ferse widerspricht dem Sohldruck nicht', st, 'explain', { de: ['Der Sohldruck wird mit und ohne q gerechnet.'], en: ['The base pressure is calculated with and without q.'] },
      { de: ['beim Sohldruck zählt sie voll', 'Verkehrslast'], en: ['for the base pressure it counts fully', 'live load'] }],
    ['Hebel der Erddruck-Anteile heisst y, h bleibt die Schichtdicke', st, 'explain', { de: ['ist y = D − z mit D = 5.00 m', 'Hebel a bzw. y [m]', '\\Sigma E \\cdot y = ', 'im unteren Drittelspunkt'], en: ['is y = D − z with D = 5.00 m', '\\Sigma E \\cdot y = '] },
      { de: ['h = D − z', '\\Sigma E \\cdot h', 'im unteren Drittel ('], en: ['h = D − z'] }],
    ['Beiwert im Anteil der Auflast wie im Erddruck-Schritt', st, 'exam', { de: ['E_{\\text{aq1}} = K_{\\text{ah1}} \\cdot q'] }, { de: ['K_{\\text{ah},1}'] }],
    ['Kippen: 0.7 ist fest, keine Eingabe', st, 'exam', { de: ['γ_E = 1.35. Fest: 0.7 auf dem Erdwiderstand.'], en: ['Fixed: 0.7 on the passive resistance.'] }],
    ['3·a_R ist erklärt', st, 'explain', { de: ['Dabei ist a_R der Abstand der Resultierenden vom gedrückten Rand'], en: ['Here a_R is the distance of the resultant from the compressed edge'] }],
    ['Geneigte Sohle: gedreht, hinauf gleiten, Teilsicherheitsbeiwert', key, 'explain',
      { de: ['Sie ist um die Spornspitze gedreht', 'müsste die schräge Sohle hinauf gleiten', 'Der Teilsicherheitsbeiwert erhöht nur die treibende Kraft', 'hält den gleitenden Körper nicht'],
        en: ['it is rotated about the toe tip', 'slide up the inclined base', 'the partial factor only increases the driving force', 'does not hold the sliding body'] },
      { de: ['hangaufwärts', 'Lastfaktor', 'schiebt nicht mit'], en: ['uphill', 'load factor'] }],
  ]);
  for (const code of ['de', 'en']) {
    const high = inLang(code, () => WALL_MESSAGES.wallBaseAboveSole({ depth: 5, H: 6 }));
    checks.push(check(code === 'de' ? high.includes('höher als das Gelände vor der Mauer (H = 6 m)') : high.includes('higher than the ground in front of the wall (H = 6 m)'), `Fundament über dem Gelände vorn: Meldung nennt das Gelände (${code}): ${high.slice(0, 90)}`));
  }
  const box = (sym) => termsFor('wall').find((t) => t.sym === sym);
  checks.push(check(box('b′') && box('D<sub>R</sub>') && !/b′/.test(box('b, b<sub>L</sub>, b<sub>W</sub>, b<sub>R</sub>').text.de) && !/1\.35/.test(box('γ<sub>Q</sub>').text.de), 'Begriffe Stützmauer: b′ und D_R nur mit geneigter Sohle, γ_Q nur 1.5'));
  return { title: 'Wortlaut Stützmauer: ein Zeichen je Grösse, Herkunft der Zahlen', checks };
}

function footingGroup() {
  const strip = () => example('fundament-streifen-kies');
  const pad = () => example('fundament-einzel-ausmitte');
  const checks = sentenceChecks([
    ['c_d mit γ_c, auch ohne Kohäsion; γ_d eingeführt', strip, 'exam', { de: ['c_d = \\dfrac{c_k}{\\gamma_c}', 'Wichten: γ_d = γ / γ_γ.', '\\gamma_2 = \\gamma_d = \\dfrac{\\gamma}{\\gamma_\\gamma}'], en: ['Unit weights: γ_d = γ / γ_γ.'] }, { de: ['c_d = c_k ='] }],
    ['Ein Wort: Sohldruck, nicht Pressung', pad, 'explain', { de: ['Sohldruck und Setzung', 'der mittlere Sohldruck auf der reduzierten Fläche'], en: ['Base pressure and settlement', 'the mean base pressure on the effective area'] }, { de: ['Pressung', 'pressung'] }],
    ['p der Setzung ist der Sohldruck σ', strip, 'exam', { de: ['p = \\sigma = \\dfrac{V_k}{b}'] }],
    ['γ₂: Schicht an der Sohle, linear interpoliert', pad, 'explain', { de: ['γ₂ ist die Wichte der Schicht an der Sohle', 'linear interpoliert'], en: ['γ₂ is the unit weight of the layer at the base'] }, { de: ['geradlinig eingeschaltet', 'er reicht etwa so tief, wie b′ breit ist'] }],
    ['Bruchkörper: Herkunft der Tiefe, geht nicht in σ_f ein', strip, 'explain', { de: ['Der Bruchkörper nach Prandtl reicht mit b′ und φ_d bis rund', 'geht nicht in σ_f ein'], en: ['it does not enter σ_f'] }],
    ['Setzung: I(ζ) aus den Eckwerten I_E, ein einziger Steifemodul begründet', strip, 'explain', { de: ['I(\\zeta) = 2 \\cdot I_E(y_K) + 2 \\cdot {I_E(b - y_K)}', 'liegt nur Schicht 2: Es zählt ihr Steifemodul M_E = 60 MN/m².'], en: ['there is only layer 2: its constrained modulus M_E = 60 MN/m² counts.'] }, { de: ['\\sum \\dfrac{\\Delta J_{s,i}}{M_{E,i}}'] }],
    ['Rechteck: I(ζ) aus vier Eckwerten', pad, 'explain', { de: ['I(\\zeta) = {I_E(x_K, y_K)} + {I_E(l - x_K, y_K)}'] }],
    ['3a erklärt', strip, 'explain', { de: ['Dabei ist a der Abstand der Resultierenden vom gedrückten Rand.'], en: ['Here a is the distance of the resultant from the compressed edge.'] }],
    ['Ein Wort: Teilsicherheitsbeiwert, wie im Eingabefeld', pad, 'explain', { de: ['Teilsicherheitsbeiwerte γ_G = 1.35, γ_Q = 1.5.', 'Teilsicherheitsbeiwerte γ_φ = 1.2', 'Teilsicherheitsbeiwert γ_R ='], en: ['Partial factors γ_G = 1.35, γ_Q = 1.5.', 'Partial factor γ_R ='] }, { de: ['Lastbeiwert', 'Widerstandsbeiwert'], en: ['oad factor', 'esistance factor'] }],
  ]);
  const terms = termsFor('footing');
  const text = (sym) => (terms.find((t) => t.sym === sym) || { text: { de: '' } }).text.de;
  checks.push(check(text('m').startsWith('Waagrechte Last geteilt durch senkrechte Last') && !/ m: /.test(text('i<sub>c</sub>, i<sub>q</sub>, i<sub>γ</sub>')) && text('c<sub>u</sub>') && !/c<sub>u/.test(text('c<sub>k</sub>, c<sub>d</sub>')), 'Begriffe Fundament: m und c_u stehen nur da, wo sie vorkommen'));
  return { title: 'Wortlaut Fundament: ein Wort je Grösse, Herkunft der Zahlen', checks };
}

function commonGroup() {
  const checks = [];
  for (const code of ['de', 'en']) {
    inLang(code, () => checks.push(check(approxLine('<annotation>a \\approx 1</annotation>').includes(code === 'de' ? 'ungerundeten Zwischenwerten' : 'unrounded intermediate values') && approxLine('<annotation>a = 1</annotation>') === '', `„≈“ wird erklärt, sobald es vorkommt (${code})`)));
    // die Beiwerte K gehen gerundet ein; ohne K (Böschung, Fundament) stimmt der einfache Satz (zweiter Lesertest 24.12.2026)
    inLang(code, () => {
      const word = code === 'de' ? 'nur die Erddruckbeiwerte K' : 'only the earth pressure coefficients K';
      const told = (id) => approxLine(`\\approx ${solutionHtml(example(id))}`).includes(word);
      const wrong = [['start', true], ['ruhedruck', true], ['passiv', true], ['spundwand-mehrfach', true], ['stuetzmauer', true], ['spundwand-frei', false], ['boeschung-lehm', false], ['fundament-streifen-kies', false]].filter(([id, want]) => told(id) !== want).map(([id]) => id);
      checks.push(check(!wrong.length, `„≈“: gerundete Erddruckbeiwerte K sind genannt, wo sie vorkommen (${code})${wrong.length ? ` – ${wrong.join(', ')}` : ''}`));
      checks.push(check((code === 'de' ? /ebene Gleitfuge dient zum Vergleich/ : /planar slip surface is for comparison/).test(modeDescription('slope')), `Kopftext Böschung: Die ebene Gleitfuge zählt nicht zur kleinsten Sicherheit (${code})`));
    });
  }
  // Englisch: übliche Fachwörter, in allen Beispielen und in den Begriffen
  const old = /load figure|trapezium|gaping|joint gapes|base joint|sliding joint|deeper joint|reduced area|air side|deep slip surface|unyielding|moment theorem|(?<![a-z])centric|substitute friction|after (?:Coulomb|Prandtl)|construction design/i;
  for (const item of EXAMPLES) {
    const hit = inLang('en', () => solutionText(exampleModel(item))).match(old);
    checks.push(check(!hit, `Englische Fachwörter: ${item.id}${hit ? ` – „${hit[0]}“` : ''}`));
  }
  const termHits = ['earth', 'sheet', 'beam', 'wall', 'slope', 'footing'].flatMap((area) => termsFor(area)).filter((term) => old.test(term.text.en)).map((term) => term.sym);
  checks.push(check(!termHits.length, `Englische Fachwörter in den Begriffen${termHits.length ? `: ${termHits.join(', ')}` : ''}`));
  const one = (area, sym) => termsFor(area).filter((t) => t.sym === sym).map((t) => t.text.de);
  checks.push(check(one('wall', 'T').length === 1 && one('wall', 'T')[0].includes('bis zur Fundamentsohle') && one('sheet', 'T').length === 1 && !one('sheet', 'T')[0].includes('Fundament'), 'Begriff T: Stützmauer bis zur Fundamentsohle, Spundwand unter die Sohle'));
  checks.push(check(['earth', 'sheet', 'wall', 'slope', 'footing'].every((area) => one(area, 'z<sub>GWS</sub>').length === 1 && one(area, 'z<sub>GWS</sub>')[0].includes('Krone') === (area === 'slope')), 'Begriff z_GWS: „unter der Krone“ nur bei der Böschung'));
  checks.push(check(one('wall', 'p<sub>Sohle</sub>').length === 1 && one('wall', 'p<sub>Sohle</sub>')[0].includes('Gelände vor der Mauer'), 'Begriff p_Sohle: Stützmauer auf dem Gelände vor der Mauer'));
  return { title: 'Wortlaut überall: „≈“ und Begriffe je Bereich', checks };
}

// „Aus Foto“: Angaben, die nicht zur Aufgabe gehören, heissen im Hinweis wie im Eingabefeld, nie wie der Pfad im Modell
function photoGroup() {
  const numbers = ['footing.VQ', 'footing.eb', 'footing.deltaR', 'footing.zs', 'slope.n', 'slope.Freq', 'slope.qDist', 'slope.toeLevel', 'sheetPile.u', 'wall.hW', 'wall.soleAngle', 'wall.keyX', 'T'];
  const choices = [['footing.shape', 'rect'], ['slope.water', 'parallel'], ['slope.method', 'char'], ['sheetPile.soil', 'fine'], ['sheetPile.anchored', 'ja'], ['qCategory', 'Q1'], ['delta', '1/3']];
  const task = { aufgabe: 'ruhedruck', title: '', layers: [{ seite: 'aktiv', h: 5, gamma: 19, phi: 0, c: 10, ME: 0 }], werte: [{ feld: 'H', wert: 4 }, ...numbers.map((feld) => ({ feld, wert: 2 }))], optionen: choices.map(([feld, wert]) => ({ feld, wert })), bermen: [], nicht_uebertragen: [], hinweise: [] };
  const want = {
    de: ['veränderliche Last V_Q = 2 kN', 'Ausmitte e_b = 2 m', 'Lastneigung δ_R = 2°', 'erforderliche Sicherheit F_erf = 2', 'Kote des Fusses = 2 m', 'Kopfüberstand u = 2 m', 'h_W = 2 cm', 'Sohlneigung α_s = 2°', 'a_N = 2 cm',
      'Form = Rechteck', 'Wasser = Hangwasser', 'Nachweis = Kap. 9', 'Bodenart = feinkörnig', 'Anker = ja', 'Kategorie der Auflast = veränderlich', 'Wandreibung δ/φ = 1/3', 'Mit φ = 0 (undrainiert) rechnet diese Aufgabe nicht. Eingesetzt ist φ = 0.1°: Schicht 1.'],
    en: ['variable load V_Q = 2 kN', 'eccentricity e_b = 2 m', 'required factor of safety F_req = 2', 'shape = rectangle', 'water = seepage parallel to the ground', 'soil type = fine-grained', 'anchors = yes', 'wall friction δ/φ = 1/3', 'This task cannot be calculated with φ = 0 (undrained). φ = 0.1° is used instead: layer 1.'],
  };
  const inner = /\b(VQ|deltaR|Freq|qDist|toeLevel|soleAngle|hW|keyX|qCategory|anchored|parallel,|rect\b|fine\b(?!-))/;
  const checks = [];
  for (const code of ['de', 'en']) {
    const text = inLang(code, () => photoTaskModel(task).lost.join('\n'));
    const missing = want[code].filter((s) => !text.includes(s));
    checks.push(check(!missing.length && !inner.test(text) && !text.includes('undefined'), `Fremde Angaben mit Wort, Zeichen und Einheit (${code})${missing.length ? ` – fehlt: ${missing.join(' | ')}` : ''}${inner.test(text) ? ` – interner Name: ${text.match(inner)[0]}` : ''}`));
  }
  const wallTask = { ...task, aufgabe: 'stuetzmauer', layers: [{ seite: 'aktiv', h: 5, gamma: 19, phi: 30, c: 0, ME: 0 }], werte: [{ feld: 'wall.hW', wert: 400 }], optionen: [] };
  checks.push(check(inLang('en', () => photoTaskModel(wallTask).lost.join(' ')).includes('Retained height H not given: set equal to the wall height h_W (4 m).') && inLang('de', () => photoTaskModel(wallTask).lost.join(' ')).includes('Geländesprung H ohne Angabe'), 'H fehlt: Geländesprung / retained height, nicht „ground step“'));
  return { title: 'Wortlaut „Aus Foto“: Namen wie im Eingabefeld', checks };
}

function messageGroup() {
  const m = (code, key, params) => inLang(code, () => SHEET_MESSAGES[key](params, { decimals: 2 }));
  const dry = () => example('spundwand-anker');
  const checks = [
    check(m('de', 'spAnchorPreDig', { h: 3 }).startsWith('Beim Voraushub auf 3.00 m steht die Wand ohne Anker nicht') && m('en', 'spAnchorPreDig', { h: 3 }).includes('does not stand without an anchor'), 'Voraushub: Die Wand steht nicht, nicht der Aushub'),
    check(m('de', 'spAnchorNoSupport', { depth: 60 }).includes('Einen Anker tiefer setzen') && m('en', 'spAnchorNoSupport', { depth: 60 }).includes('Place an anchor lower'), 'Kein Fussauflager: Die Meldung sagt, was zu tun ist'),
    check(m('de', 'spAnchorNoSupport', { stage: 0, depth: 66 }).includes('Den obersten Anker höher setzen') && !m('de', 'spAnchorNoSupport', { stage: 0, depth: 66 }).includes('tiefer setzen') && m('en', 'spAnchorNoSupport', { stage: 0, depth: 66 }).includes('Place the top anchor higher'), 'Voraushub ohne Halt: Rat zum obersten Anker, nicht zu einem tieferen'),
    check(!m('de', 'spAnchorNoSupport', { stage: 2, depth: 60, water: false }).includes('Grundwasser') && m('de', 'spAnchorNoSupport', { stage: 2, depth: 60, water: true }).includes('Grundwasser'), 'Kein Fussauflager: Absenken nur, wenn Grundwasser eingegeben ist'),
    check(!m('de', 'spAnchorSole', { A: 90, M: 60, T: 5.7753, Tsole: 5.7751 }).includes('T_erf') && m('de', 'spAnchorSole', { A: 90, M: 60, T: 6.1, Tsole: 5.2 }).includes('T_erf = 6.10 m statt 5.20 m') && !m('en', 'spAnchorSole', { A: 90, M: 60, T: 5.7753, Tsole: 5.7751 }).includes('T_req'), 'Auflager in der Sohle: gleiche Einbindetiefe steht nicht zweimal da'),
    check(m('de', 'spAnchorFootPull', { stages: [1] }).includes('drückt die Wand am Fuss nicht gegen den Boden davor') && m('en', 'spAnchorFootPull', { stages: [1] }).includes('does not press against the soil in front'), 'Fusskraft negativ: verständlich gesagt'),
    check(m('en', 'spAnchorSlack', { nr: [2, 3], stages: [3] }).includes('Check their levels.') && m('en', 'spAnchorSlack', { nr: [2], stages: [3] }).includes('Check its level.'), 'Mehrere entlastete Anker: Mehrzahl auch am Schluss'),
    check(m('de', 'spAnchorSoft', { behind: true, phi: 18 }).startsWith('Boden mit kleinem Reibungswinkel') && m('en', 'spAnchorSoft', { phi: 18 }).startsWith('Soil with a low friction angle'), 'Kleiner Reibungswinkel heisst nicht „weich“'),
    check(m('de', 'spProfileGap', { depth: 9 }).includes('„Unterste Schicht fortsetzen“') && m('en', 'spProfileGap', { depth: 9 }).includes('“Continue the lowest layer”'), 'Schaltername wie auf der Karte'),
  ];
  const layer = { h: 5, gamma: 20, phi: 30, c: 5, soil: 'CM', est: ['phi'] };
  checks.push(check(inLang('de', () => soilHelp(layer)).includes('Leerst du das Feld, gilt wieder der Schätzwert.') && inLang('en', () => soilHelp(layer)).includes('Clear the field to get the estimate back.'), 'Bodenklasse: eigener Wert und wie man zurück zum Schätzwert kommt'));
  return { title: 'Wortlaut der Meldungen: was los ist und was zu tun ist', checks: checks.concat(sentenceChecks([
    ['Spundwand: H heisst Wandhöhe wie im Eingabefeld', dry, 'explain', { de: ['Wandhöhe H'], en: ['wall height H'] }, { de: ['freie Höhe', 'freien Höhe'], en: ['retained height', 'free height'] }],
    ['Quelle heisst überall „Skript“', () => example('spundwand-anker'), 'explain', { de: ['sieht das Skript keine Interpolation vor'], en: ['The course notes give no interpolation'] }, { de: ['Unterlage'], en: ['course material'] }],
    ['Setzungsbeiwert der Stützmauer: Quelle „Skript“', () => example('stuetzmauer', (m) => { m.wall.Js = 0.5; }), 'explain', { de: [], en: [] }, { de: ['Unterlage'], en: ['course material'] }],
    ['Erforderliche Sicherheit: ein Wort', () => example('boeschung-lehm'), 'explain', { de: ['Erforderliche Sicherheit'], en: ['Required factor of safety'] }, { de: ['Verlangte Sicherheit', 'geforderten Sicherheit'], en: [] }],
    ['Verankerte Wand: Tiefe z_0 und Teiler 1.5 ohne Rätsel', () => example('spundwand-mehrfach'), 'explain', { de: ['für die sich die Momente aus Fusskraft B, Druck von hinten und Erdwiderstand (geteilt durch 1.5) aufheben', 'der Erdwiderstand, geteilt durch 1.5, den Druck von hinten'], en: ['cancel out'] }, { de: ['Erdwiderstand durch 1.5 den', 'Erdwiderstand durch 1.5,', 'im Gleichgewicht drehen'], en: ['are in moment equilibrium'] }],
    ['Spundwand Kap. 8: Teiler 6, Faktor 1000 und Wasser in der Baugrube erklärt', () => example('spundwand-anker'), 'exam', { de: ['Der Teiler 6 gehört zur Tabelle', 'Der Faktor 1000 gleicht die Einheiten an', 'In der Baugrube steht das Wasser auf Höhe der Sohle'], en: ['The divisor 6 belongs to the table', 'The factor 1000 matches the units', 'the water stands at the excavation base'] }, { de: ['Verlangte Mindestsicherheit'], en: [] }],
    ['Stützmauer: Was nicht nachgewiesen ist, steht am Schluss', () => example('stuetzmauer', (m) => { Object.assign(m.wall, { influenceDepth: 3, Js: 0.5 }); }), 'exam', { de: ['Nicht nachgewiesen: Grundbruch unter der Sohle, Geländebruch', 'Für σ_max und die Setzung gibt es hier keinen Grenzwert'], en: ['Not checked: bearing capacity failure below the base'] }, { de: [], en: [] }],
    ['Böschung ohne freie Gleitfläche: Was nicht geprüft ist, steht am Schluss', () => example('boeschung-lehm'), 'exam', { de: ['Nicht geprüft: frei geformte Gleitflächen und Zugrisse'], en: ['Not checked: free slip surfaces and tension cracks'] }, { de: [], en: [] }],
    ['Fundament: K und z_s sind auch in „Prüfung“ erklärt', () => example('fundament-streifen-kies'), 'exam', { de: ['K ist der kennzeichnende Punkt.', 'm unter der Sohle (Eingabe;'], en: ['K is the characteristic point.', 'm below the base (input;'] }, { de: [], en: [] }],
    ['Fundament: Was nicht nachgewiesen ist, steht am Schluss', () => example('fundament-streifen-kies'), 'exam', { de: ['Nicht nachgewiesen: Gleiten, Geländebruch'], en: ['Not checked: sliding, overall stability'] }, { de: [], en: [] }],
    ['Senkrechte Spannung: ein Wort', () => example('start'), 'explain', { de: ['senkrechte Spannung σ_v'], en: ['vertical stress σ_v'] }, { de: ['Bodendruck', 'Vertikalspannung'], en: ['vertical soil pressure'] }],
  ])) };
}

// Abnahme 24.12.2026: ein Zeichen je Grösse (H, S, R) und Sätze, die nicht zu den Zahlen passten
function symbolGroup() {
  const checks = [];
  const inclined = (change) => example('stuetzmauer-sohle-nocke', (m) => { m.wall.keyX = 0; m.wall.keyB = 0; m.wall.keyT = 0; if (change) change(m); });
  const deepToe = (m) => { m.H = 3.6; Object.assign(m.layers[2], { h: 3, gamma: 21, phi: 35 }); };
  for (const mode of ['overview', 'exam', 'explain']) {
    for (const code of ['de', 'en']) {
      const wallHtml = inLang(code, () => solutionHtml(example('stuetzmauer-sohle-nocke'), mode));
      checks.push(check(!/[^A-Za-z\\_]H = H_\{/.test(wallHtml) && !/\+ H \\cdot|\+ H·sin/.test(wallHtml) && /H_k = H_\{/.test(wallHtml), `Stützmauer: Die Kraft heisst H_k, H ist der Geländesprung (${mode}, ${code})`));
      checks.push(check(!/ph,S\}/.test(wallHtml) && !/(Spornspitze|toe tip) S\b/.test(wallHtml), `Schubnocke: Die Spornspitze heisst Sp, S ist der Schwerpunkt (${mode}, ${code})`));
      // „Übersicht“ blendet Formelteile zwischen dem Zeichen und dem Ergebnis aus: Die Kreismitte darf dort nicht geteilt sein
      const circle = inLang(code, () => solutionHtml(example('boeschung-lehm'), mode));
      const lines = circle.match(/M\\,\(x[^<]{0,40}y\)[^<]*/g) || [];
      checks.push(check(lines.length > 0 && lines.every((s) => !/\\underline/.test(s) || !/(?<!\{)\\mid/.test(s)), `Böschung: Kreismitte M (x | y) bleibt ganz (${mode}, ${code})`));
      const free = inLang(code, () => solutionHtml(example('boeschung-weiche-schicht'), mode));
      checks.push(check(!/<th[^>]*>R<\/th>/.test(free) && !/, R, T, Q in kN/.test(free), `Freie Gleitfläche: Der Widerstand heisst R_i, R ist der Radius (${mode}, ${code})`));
    }
  }
  const says = (code, model) => inLang(code, () => solutionText(model, 'explain'));
  for (const [code, presses, lifts, wrong] of [['de', 'zusätzlich auf die Fuge', 'auf die Fuge drückt nur das Gewicht', /N′ etwas grösser als V_d/], ['en', 'presses on the joint with an additional', 'only the weight presses on the joint', /N′ slightly larger than V_d/]]) {
    const [plain, wet, deep] = [says(code, inclined()), says(code, inclined((m) => { m.gws = 3; })), says(code, inclined(deepToe))];
    checks.push(check(plain.includes(presses) && !plain.includes(lifts) && deep.includes(lifts) && !deep.includes(presses), `Geneigte Sohle: H_k drückt auf die Fuge, mit grossem Erdwiderstand ist H_k = 0 (${code})`));
    checks.push(check(![plain, wet, deep].some((s) => wrong.test(s)), `Geneigte Sohle: kein Vergleich von N′ mit V_d·cos α_s, der mit Wasser nicht stimmt (${code})`));
  }
  // Das Urteil eines Schritts kommt aus seinen Ergebniszeilen (.sol-res): Ein ✗ darf nicht nur in einer Formelzeile stehen
  const rows = [['klafft zu weit mit q', (m) => { m.q = 80; m.wall.bR = 120; }, false], ['ohne Änderung', () => {}, true]];
  for (const [name, change, good] of rows) {
    const model = example('stuetzmauer', change);
    const run = compute(model, MODULES);
    for (const mode of ['overview', 'exam', 'explain']) {
      const step = solutionHtml(model, mode).split('<section ').find((s) => /<\/span>\s*Sohldruck/.test(s) || /Sohldruck<\/h3>/.test(s)) || '';
      const lines = (step.match(/<div class="sol-res[^"]*"[\s\S]*?<\/div>/g) || []).join('');
      checks.push(check(run.wall.soilPressure.ok === good && verdictOf(lines) === (good ? 'ok' : 'bad') && verdictOf(step) === verdictOf(lines), `Sohldruck ${name}: Urteil des Schritts wie im Kopf (${mode})`));
    }
  }
  return { title: 'Wortlaut Abnahme: H_k, Sp, R_i, Kreismitte, geneigte Sohle', checks };
}

// Abnahme 24.12.2026: Zahlen, die im Lösungsweg ohne Rechnung standen (Böschung: Last und Wasser je Abschnitt der ebenen
// Gleitfuge; Stützmauer: Erdwiderstand bis zur Spornspitze, Sohldruck ohne q mit Kohäsion, Ausmitte beim Gleiten)
function originGroup() {
  const checks = [];
  const num = (s) => Number(String(s).replace('−', '-'));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const table = (html, cls) => [...((html.split(cls)[1] || '').split('</table>')[0]).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => num(c[1].replace(/<[^>]+>/g, '')))).filter((r) => r.length);
  for (const id of ['boeschung-hangwasser', 'boeschung-gws-auflast', 'boeschung-berme']) {
    const model = example(id);
    const { wedge } = compute(model, MODULES).slope;
    const wet = Math.abs(wedge.U || 0) > 1e-9;
    for (const mode of ['exam', 'explain']) {
      const html = solutionHtml(model, mode);
      const rows = table(html, 'gb-sol-wedge-parts');
      const cos = Math.cos((wedge.theta * Math.PI) / 180);
      const good = rows.length === wedge.parts.length && rows.length > 1 && rows.every((r) => {
        const [V, U, N] = wet ? [r[4], r[5], r[6]] : [r[4], 0, r[5]];
        return near(N, V * cos - U, 0.03);
      });
      checks.push(check(good, `${id}: N_i folgt aus den gezeigten V_i${wet ? ' und U_i' : ''} (${mode})`));
      checks.push(check(near(rows.reduce((s, r) => s + r[4], 0), (wedge.G || 0) + (wedge.P || 0), 0.03) && html.includes('senkrecht über dem Abschnitt i der Fuge'), `${id}: ΣV_i ist die ganze Last des Keils, der Text sagt es (${mode})`));
    }
  }
  const key = (change) => example('stuetzmauer-sohle-nocke', change);
  const twoFronts = (m) => {
    const p = m.layers.find((l) => l.side === 'passive');
    m.layers.push({ ...p, id: 99, h: 5, gamma: 21, phi: 32, c: 4 });
    p.h = 0.8;
  };
  for (const [name, model] of [['eine Schicht', key()], ['zwei Schichten, unten mit Kohäsion', key(twoFronts)]]) {
    const run = compute(model, MODULES);
    const text = solutionText(model, 'exam');
    const line = (text.match(/E_\{\\text\{ph,Sp\}\} = [^\n]*/) || [''])[0];
    checks.push(check(run.wall.sliding.deep && /\\dfrac\{e.*h_\{\\text\{Sp\}\}/.test(line) && line.includes(run.wall.sliding.deep.EPassToe.toFixed(2)) && text.includes('h_{\\text{Sp}} = D - z_'), `Schubnocke, ${name}: E_ph,Sp ist vorgerechnet`));
  }
  for (const code of ['de', 'en']) {
    const keyText = inLang(code, () => solutionText(key(), 'explain'));
    checks.push(check(/(Schubnocke: Der Erdwiderstand reicht|Shear key: the passive resistance reaches)/.test(keyText) && !/\(↻, [+−]\d|\(↺, [+−]\d/.test(keyText), `Schubnocke: keine Teilmomente ohne Rechnung (${code})`));
  }
  // Stützmauer mit Kohäsion, Zugzone und veränderlicher Auflast
  const cohesive = (change) => example('stuetzmauer', (m) => { m.q = 10; for (const l of m.layers) if (l.side !== 'passive') Object.assign(l, { c: 5, phi: 27.5 }); m.wall.slidingCohesion = true; if (change) change(m); });
  for (const [name, model] of [['ohne Mindesterddruck', cohesive((m) => { m.minPressure = false; })], ['mit Mindesterddruck', cohesive((m) => { m.minPressure = true; m.q = 25; })], ['geneigte Sohle', cohesive((m) => { m.minPressure = false; m.wall.soleAngle = 6; })]]) {
    const run = compute(model, MODULES);
    const sp0 = run.wall.soilPressure.cases.withoutQ;
    for (const mode of ['exam', 'explain']) {
      const text = solutionText(model, mode);
      const part = text.split('Ohne die veränderliche Auflast q')[1] || '';
      checks.push(check(sp0 && part.includes('Darum ist der Erddruck hier ohne q neu gerechnet') && !part.includes('alles andere bleibt gleich') && /\\sigma_\{\\text\{v,oben\}\} - q/.test(part), `Sohldruck ohne q, ${name}: Erddruck neu gerechnet und gezeigt (${mode})`));
      const mh = (part.match(/M_H = [^\n]*/) || [''])[0];
      // Gruppen wie „0.7 \cdot (a + b) + c - (d + e)“: Erdwiderstand × 0.7 (Entscheid 26.12.2026), Kohäsion, treibende Anteile
      const terms = (mh.split(/ (?:=|\\approx) /)[2] || '');
      const inner = (s) => s.split(/ (?=[+-] )/).reduce((a, b) => a + Number(b.replace(/ /g, '')), 0);
      const sum = [...terms.matchAll(/([+-] ?|^)(?:([\d.]+) \\cdot )?(?:\(([^)]*)\)|([\d.]+))/g)].reduce((a, t) => a + (t[1].startsWith('-') ? -1 : 1) * Number(t[2] || 1) * inner(t[3] || t[4]), terms ? 0 : NaN);
      checks.push(check(near(sum, sp0.Mh, 0.06) && mh.includes(sp0.Mh.toFixed(2)), `Sohldruck ohne q, ${name}: M_H ist die Summe der gezeigten Momente (${mode})`));
      checks.push(check(/e_\{\\text\{G\}\} = \\left\|/.test(text) && /M_\{\\text\{G\}\} = (?:M_V|M_\{\\text\{V,G\}\}) \+ M_H/.test(text), `Kohäsion in der Sohle, ${name}: Ausmitte e_G ist hergeleitet (${mode})`));
    }
  }
  const tension = solutionText(cohesive((m) => { m.minPressure = false; }), 'exam');
  checks.push(check(tension.includes('e_{\\text{ah1},t_0}') && !/\(e_\{\\text\{ah1,oben\}\} - /.test(tension) && !/- e_q\)/.test(tension), 'Zugzone: Der Druck in der Tiefe t_0 heisst nicht e_oben, die Auflast steht als K·q'));
  const plainText = solutionText(example('stuetzmauer', (m) => { m.q = 10; }), 'explain');
  checks.push(check(plainText.includes('der Erddruck aus q; alles andere bleibt gleich') && !plainText.includes('neu gerechnet'), 'Sohldruck ohne q ohne Kohäsion: nur G_q und E_aq fallen weg'));
  // Urteil des Schritts Sohldruck wie in der Kopfzeile, auch wenn die Resultierende nur mit q ausserhalb der Sohle liegt
  // (Änderungsprüfung 24.12.2026: Der Schritt erbte dort das ✓ des Falls ohne q); kein roher Unterstrich im Text
  const seen = { ok: 0, bad: 0, outsideOnlyWithQ: 0 };
  const wrong = [];
  const raw = [];
  for (const soleAngle of [0, 12]) for (const q of [0, 10, 40, 80]) for (const bR of [60, 100, 200, 320]) for (const c of [0, 8]) {
    const model = example('stuetzmauer', (m) => {
      Object.assign(m, { q, minPressure: false });
      Object.assign(m.wall, { bR, soleAngle });
      for (const l of m.layers) if (l.side !== 'passive') l.c = c;
    });
    const sp = compute(model, MODULES).wall.soilPressure;
    const html = solutionHtml(model, 'exam');
    const step = html.split('<section ').find((s) => /<\/span>Sohldruck/.test(s)) || '';
    const lines = [...step.matchAll(/<div class="sol-res[\s\S]*?<\/div>/g)].map((m) => m[0]).join('');
    const name = `α_s ${soleAngle}°, q ${q}, b_R ${bR}, c ${c}`;
    if (Number.isFinite(sp.e) && verdictOf(lines) !== (sp.ok ? 'ok' : 'bad')) wrong.push(name);
    if (/<\/sub>_/.test(html)) raw.push(name);
    seen[sp.ok ? 'ok' : 'bad'] += 1;
    if (sp.cases && !sp.cases.withQ.valid && sp.cases.withoutQ.ok) seen.outsideOnlyWithQ += 1;
  }
  checks.push(check(!wrong.length && seen.ok > 5 && seen.bad > 5 && seen.outsideOnlyWithQ > 0, `Sohldruck: Urteil des Schritts wie im Kopf (${seen.ok} ✓, ${seen.bad} ✗, davon ${seen.outsideOnlyWithQ} nur mit q ausserhalb)${wrong.length ? ` – falsch: ${wrong.slice(0, 4).join('; ')}` : ''}`));
  checks.push(check(!raw.length, `Stützmauer: kein roher Unterstrich im Text${raw.length ? ` – ${raw.slice(0, 3).join('; ')}` : ''}`));
  return { title: 'Lösungsweg Abnahme: Herkunft der Zahlen', checks };
}

// Entscheide des Nutzers vom 25.12.2026 (Prüfrunde 26-12, zweite Runde)
function decisionGroup() {
  const checks = [];
  const plain = (html) => decode(String(html).replace(/<sub>([^<]*)<\/sub>/g, '_$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  const stepOf = (text, title) => (text.split('<section ').find((s) => new RegExp(`</span>\\s*${title}`).test(s)) || '');
  // Sohldruck: Bei breiter Ferse ist e ohne q grösser, der Druck aber mit q. Oben, in der Skizze, im Lösungsweg und in
  // „Eigene Lösung prüfen“ steht der grösste Druck, und der Fall steht dabei (vorher stand überall 104.88 statt 134.45)
  const wide = () => example('stuetzmauer', (m) => { m.q = 50; m.qCategory = 'Q1'; m.wall.bR = 350; m.wall.bL = 100; });
  const model = wide();
  const run = compute(model, MODULES);
  const { withQ, withoutQ } = run.wall.soilPressure.cases;
  const [big, small] = [withQ.sigmaMax.toFixed(2), withoutQ.sigmaMax.toFixed(2)];
  const more = run.wall.soilPressureEav.sigmaMax.toFixed(2); // mit E_av (Zusatz, Entscheid 28.12.2026)
  checks.push(check(run.wall.soilPressure.governing === 'withoutQ' && withoutQ.e > withQ.e && withQ.sigmaMax > withoutQ.sigmaMax + 20, `Breite Ferse: e ohne q grösser, σ_max mit q grösser (${big} statt ${small} kN/m²)`));
  for (const [code, wo, wi, both] of [['de', 'ohne q', 'mit q', 'Für die Ausmitte e ist der Fall ohne q massgebend, für σ_max der Fall mit q'], ['en', 'without q', 'with q', 'The case without q governs for the eccentricity e, the case with q for σ_max']]) {
    const card = inLang(code, () => plain(wallHtml(run.wall, { decimals: 2 })));
    checks.push(check(card.includes(`σ_max (${wi}`) && card.includes(big) && !card.includes(small) && card.includes(`e (${wo})`) && card.includes(`N_S (${wo})`) && card.includes(both), `Karte Sohldruck: grösster Druck ${big} mit seinem Fall (${code})`));
    const drawing = inLang(code, () => drawFigure(model, run.ep, { sheet: null, wall: run.wall, slope: null, footing: null }, { width: 900, decimals: 2, pressure: 'normal' }).svg);
    checks.push(check(plain(drawing).includes(`= ${big} (${wi})`) && !plain(drawing).includes(small), `Skizze: Sohldruck ${big} mit seinem Fall (${code})`));
    for (const mode of ['overview', 'exam', 'explain']) {
      const raw = stepOf(inLang(code, () => renderSolution(model, run.ep, { sheetPile: null, wall: run.wall }, { mode, decimals: 2, sketch: true })), code === 'de' ? 'Sohldruck' : 'Base pressure');
      const step = plain(raw);
      const picture = plain((raw.match(/<figure[\s\S]*?<\/figure>/) || [''])[0]);
      checks.push(check(step.includes(both) && step.includes(code === 'de' ? `ist σ_max = ${more} kN/m² statt ${big} kN/m²` : `σ_max = ${more} kN/m² instead of ${big} kN/m²`) && step.includes(code === 'de' ? '(massgebend für σ_max)' : '(governs for σ_max)') && step.includes(code === 'de' ? '(massgebend für e)' : '(governs for e)'), `Lösungsweg Sohldruck nennt beide Fälle, σ_max = ${big} und mit E_av ${more} (${mode}, ${code})`));
      checks.push(check(picture.includes(`= ${big}`) && !picture.includes(small) && !picture.includes(more), `Schrittskizze Sohldruck zeigt ${big} (${mode}, ${code})`));
    }
  }
  const target = selfCheckTargets(model, run.ep, { wall: run.wall }).find((t) => t.key === 'mSmax');
  checks.push(check(target && Math.abs(target.value - withQ.sigmaMax) < 1e-9, 'Eigene Lösung prüfen: σ_max ist der grösste Druck'));
  // gleicher Fall für e und σ_max: nichts doppelt, kein Fall an den Zahlen
  const plainRun = compute(example('stuetzmauer', (m) => { m.q = 10; m.qCategory = 'Q1'; }), MODULES);
  const plainCard = plain(wallHtml(plainRun.wall, { decimals: 2 }));
  checks.push(check(plainRun.wall.soilPressure.governing === plainRun.wall.soilPressure.sigmaCase && !/\(mit q|\(ohne q/.test(plainCard) && plainCard.includes(plainRun.wall.soilPressure.sigmaMax.toFixed(2)), 'Karte: gehören e und σ_max zum selben Fall, steht kein Fall an den Zahlen'));
  // Nr. 11: drei Sätze · Nr. 12: jedes Zeichen heisst nur eine Sache. [Titel, Modell, muss dastehen, darf nicht dastehen]
  const both2 = ['de', 'en'];
  const whole = (m, code, mode = 'explain', sketch = true) => inLang(code, () => { const r = compute(m, MODULES); return decode(String(m.mode === 'slope' ? slopeSolution(m, r.slope, { mode, decimals: 2, start: 1, sketch }).html : renderSolution(m, r.ep, { sheetPile: r.sheet, wall: r.wall }, { mode, decimals: 2, sketch }))); });
  const wet = (change = () => {}) => example('stuetzmauer', (m) => { Object.assign(m, { q: 20, qCategory: 'G', gws: 2.5, T: 0 }); change(m); });
  const holds = (title, model3, code, need, not = [], mode = 'explain') => {
    const text = whole(model3, code, mode);
    const seen = plain(text) + text;
    const miss = need.filter((s) => !seen.includes(s));
    const bad = not.filter((s) => seen.includes(s));
    checks.push(check(!miss.length && !bad.length, `${title} (${code}, ${mode})${miss.length ? ` – fehlt: ${miss.join(' | ')}` : ''}${bad.length ? ` – steht noch da: ${bad.join(' | ')}` : ''}`));
  };
  holds('Stützmauer, Wasserdruck: keine Baugrube, vorn bis zum Gelände', wet(), 'de', ['Hinter der Mauer steht Grundwasser.', 'Vor der Mauer steht das Wasser höchstens bis zum Gelände, hinter der Mauer bis zum GWS.', 'Unter dem Gelände vor der Mauer drückt das Wasser von beiden Seiten.'], ['Baugrube steht das Wasser', 'nter der Sohle drückt das Wasser von beiden Seiten']);
  holds('Stützmauer, Wasserdruck: keine Baugrube, vorn bis zum Gelände', wet(), 'en', ['In front of the wall the water stands at most up to ground level, behind the wall up to the GWL.', 'Below the ground in front of the wall the water presses from both sides.'], ['In the excavation the water', 'elow the base the water presses from both sides']);
  holds('Erddruck mit Einbindung: dort bleibt die Baugrube', example('kohaesion-gws', (m) => { m.T = 2; }), 'de', ['In der Baugrube steht das Wasser höchstens bis zur Sohle']);
  holds('Momententabelle: Hebel von U wie gerechnet, x_U − x_K', wet(), 'de', ['sein Hebel a_U = x_U − x_K läuft entlang der Sohle', 'M_U = U \\cdot x_U = '], ['s_U', 's_K']);
  holds('Momententabelle: Hebel von U wie gerechnet, x_U − x_K', wet(), 'en', ['its lever arm a_U = x_U − x_K runs along the base'], ['s_U', 's_K']);
  holds('Geneigte Sohle: Lage von U mit Strich, x′_U − x′_K', wet((m) => { m.wall.soleAngle = 6; }), 'de', ['sein Hebel a_U = x′_U − x′_K läuft entlang der Sohle', "M_U = U \\cdot x'_U = ", "N'_S = V_S \\cdot \\cos \\alpha_s + H_k \\cdot \\sin \\alpha_s - U"], ['s_U', 's_K', "\\dfrac{N'}{b'}"]);
  // Änderungsprüfung 25.12.2026: Bei geneigter Sohle ist N′_S nicht V_S − U, und das Gewicht zählt mit γ_G,stb
  const tilt = (change = () => {}) => wet((m) => { m.wall.soleAngle = 6; change(m); });
  for (const mode of ['exam', 'explain']) {
    holds('Geneigte Sohle: U mindert N′_S', tilt(), 'de', ['beim Sohldruck (mindert N′_S, wirksamer Sohldruck)', 'Das Gewicht zählt in N′ und T_d gleich, mit γ_G,stb.'], ['V_S − U', 'mit γ_G.'], mode);
    holds('Geneigte Sohle: U mindert N′_S', tilt(), 'en', ['for the base pressure (reduces N′_S, effective base pressure)', 'The weight counts the same in N′ and T_d, with γ_G,stb.'], ['V_S − U', 'with γ_G.'], mode);
  }
  holds('Waagrechte Sohle: N′_S = V_S − U', wet(), 'de', ['beim Sohldruck (V_S − U, wirksamer Sohldruck)'], ['mindert N′_S']);
  // jedes Zeichen beim Überfahren mit seiner eigenen Erklärung: x′_K ist die Kippachse, x′_U und x′_N der Wasserdruck
  const meaning = (key) => termsFor('wall').filter((t) => (t.keys || []).some((k) => (k instanceof RegExp ? k.test(key) : k === key))).map((t) => String(t.text.de || t.text));
  for (const [key, word] of [['x_K', 'Kippachse'], ['x′_K', 'Kippachse'], ['x_K′', 'Kippachse'], ['x_U', 'Wasserdrucks'], ['x′_U', 'Wasserdrucks'], ['x_U′', 'Wasserdrucks'], ['x′_S', 'Wasserdrucks'], ['x_N', 'Schwerpunkte'], ['x′_N', '(Nocke)']]) {
    const texts = meaning(key);
    checks.push(check(texts.length === 1 && texts[0].includes(word), `Begriff ${key}: ${word}${texts.length === 1 ? '' : ` – ${texts.length} Einträge`}`));
  }
  for (const code of both2) holds('Eigengewicht 0.8 und ständige Auflast 1.35: zwei Namen', wet(), code, ['N_d = \\gamma_{G,\\text{stb}} \\cdot N = 0.8', '\\gamma_{G,\\text{dst}}', 'γ_G,stb = 0.8', 'γ_G,dst = 1.35'], ['γ_G = ', '\\gamma_G ', '\\gamma_G\\cdot']);
  // klaffende Fuge: a ist der Hebel, a_R der Abstand der Resultierenden vom Rand
  const open = () => example('stuetzmauer', (m) => { m.q = 20; m.wall.bR = 120; m.wall.bL = 30; });
  checks.push(check(compute(open(), MODULES).wall.soilPressure.gaping, 'klaffende Fuge: Beispiel klafft'));
  for (const [code, name] of [['de', 'Druck'], ['en', 'contact']]) {
    const step = stepOf(whole(open(), code), code === 'de' ? 'Sohldruck' : 'Base pressure');
    checks.push(check(['a_R = \\dfrac{b}{2} - e = ', `b_{\\text{${name}}} = 3 \\cdot a_R = `].every((s) => step.includes(s)) && !/(?:^|[^A-Za-z])3a(?![A-Za-z])/.test(plain(step)) && plain(step).includes('a_R ='), `Sohldruck: Abstand vom Rand heisst a_R, in Rechnung, Text und Skizze (${code})`));
    checks.push(check(!/(?:^|[>;\s$({])N'? = /.test(step) && step.includes('N_S = '), `Sohldruck: Kraft heisst N_S, N bleibt dem Gleiten (${code})`));
    const card = inLang(code, () => plain(wallHtml(compute(open(), MODULES).wall, { decimals: 2 })));
    checks.push(check(card.includes('3·a_R') && !/ 3a[ :]/.test(card) && card.includes(' N_S '), `Karte Sohldruck: N_S und 3·a_R (${code})`));
  }
  // Spundwand mit Ankern: „Why two pressure diagrams?“, E_ah,F unter der Sohle, T_erf aufgerundet auch in der Skizze
  const beam = (anchors, foot, H = 6) => example('spundwand-mehrfach', (m) => { m.H = H; Object.assign(m.sheetPile, { anchors, foot }); });
  holds('Zwei Lastfiguren bei einem Anker: das Trapez belastet den Anker stärker', beam([1.2], 'zero', 4), 'en', ['The rectangle usually loads the toe more, the trapezoid the anchor.'], ['loads the top anchor and the toe more']);
  holds('Zwei Lastfiguren bei mehreren Ankern: unverändert', beam([1.5, 3.5], 'zero'), 'en', ['The rectangle usually loads the top anchor and the toe more, the trapezoid the levels in between.']);
  for (const code of both2) holds('Fussauflager in der Sohle: Erddruck darunter heisst E_ah,F', beam([1.5, 3.5], 'sole'), code, ['S = B + \\gamma_G \\cdot ', 'E_{ah,F}', code === 'de' ? 'E_ah,F: aktiver Erddruck unter der Sohle' : 'E_ah,F: active earth pressure below the base'], ['(E_{ah} + ', '\\gamma_G \\cdot E_{ah} =']);
  for (const foot of ['sole', 'zero']) for (const H of [5.5, 6, 6.3, 6.7, 7]) {
    const m = beam([1.5, 3.5], foot, H);
    const r = compute(m, MODULES);
    const stage = r.sheet.beam && r.sheet.beam.TreqStage;
    if (!stage || !stage.last || stage.kind !== 'beam') continue;
    const step = stepOf(whole(m, 'de', 'exam'), 'Einbindetiefe für das Fussauflager');
    const text = (step.match(/T_\{\\text\{erf\}\}[^<]*\\underline\{\\underline\{(\d+\.\d+)/) || [])[1];
    checks.push(check(text && plain(step).replace(/ /g, '').includes(`T_erf=${text}`) || (text && step.replace(/<[^>]+>/g, '').includes(`Terf = ${text}`)), `Skizze Fussauflager: T_erf wie im Text aufgerundet (${foot}, H = ${H} m: ${text})`));
  }
  // Böschung: A ist die Kohäsion je Lamelle bzw. die Ankerkraft, die Spalte heisst Fläche; h_1 ist die Teilhöhe mit Bermen
  const slopeWet = () => example('boeschung-hangwasser', (m) => { m.slope.berms = [{ z: 3, b: 2, angle: 38.66 }]; });
  holds('Hangwasser: Dicke der obersten Schicht heisst h_S', slopeWet(), 'de', ['m = \\dfrac{h_S - d}{h_S}', '(Tiefe h_S)'], ['\\dfrac{h_1 - d}{h_1}', '(Tiefe h_1)', 'z = h_1']);
  holds('Hangwasser: Dicke der obersten Schicht heisst h_S', slopeWet(), 'en', ['m = \\dfrac{h_S - d}{h_S}', '(depth h_S)'], ['\\dfrac{h_1 - d}{h_1}', '(depth h_1)', 'z = h_1']);
  for (const [code, word, unit] of [['de', 'Fläche', 'Fläche in m²'], ['en', 'Area', 'area in m²']]) {
    const text = plain(whole(example('boeschung-gws-auflast', (m) => { m.layers = [{ id: 0, side: 'active', h: 2, gamma: 19, phi: 30, c: 5, ME: null }, { id: 1, side: 'active', h: 20, gamma: 20, phi: 27, c: 10, ME: null }]; }), code));
    checks.push(check(text.includes(unit) && text.includes(` ${word} `) && !/[;,] A in m²/.test(text) && !text.includes('= γ · A '), `Lamelle über mehreren Schichten: Spalte „${word}“ statt A (${code})`));
  }
  return { title: 'Entscheide 25.12.2026', checks };
}

// Nr. 7 bis 10 der Vorlage-Seite (Entscheid des Nutzers 25.12.2026): Formeln, die sich die fremden Leser selbst dazudenken
// mussten. Die Zahlen werden aus dem Text gelesen und nachgerechnet
function formulaGroup() {
  const checks = [];
  const codes = ['de', 'en'];
  const html = (m, mode, code) => inLang(code, () => { const r = compute(m, MODULES); return decode(String(m.mode === 'slope' ? slopeSolution(m, r.slope, { mode, decimals: 2, start: 1 }).html : m.mode === 'footing' ? footingSolution(m, r.footing, { mode, decimals: 2, start: 1 }).html : renderSolution(m, r.ep, { sheetPile: r.sheet, wall: r.wall }, { mode, decimals: 2 }))); });
  const plain = (text) => String(text).replace(/<sub>([^<]*)<\/sub>/g, '_$1').replace(/<[^>]+>/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
  const nums = (text) => (String(text).match(/-?\d+\.\d+|-?\d+/g) || []).map(Number);
  const RAD = Math.PI / 180;

  // 7 Böschung: Höhe, Gewicht und Teilung der Lamellen
  const berm = () => example('boeschung-hangwasser', (m) => { m.slope.berms = [{ z: 3, b: 2, angle: 38.66 }]; });
  const level = (gws, H = 8) => () => example('boeschung-gws-auflast', (m) => { m.gws = gws; if (m.slope.H !== undefined) m.slope.H = H; });
  const slopes = [['Lehm', () => example('boeschung-lehm')], ['Hangwasser', () => example('boeschung-hangwasser')], ['Hangwasser mit Berme', berm], ['Wasser über dem Fuss', level(4)], ['Wasser hoch', level(1)], ['Wasser, zwei Schichten', level(2)]];
  let tables = 0;
  for (const [name, make] of slopes) for (const code of codes) for (const mode of ['exam', 'explain']) {
    const model = make();
    const sl = compute(model, MODULES).slope;
    const text = html(model, mode, code);
    const m = text.match(/x_\{\d+\} - x_M = (-?[\d.]+) - \(?(-?[\d.]+)\)? (?:=|\\approx) (-?[\d.]+)[\s\S]*?= (-?[\d.]+) - \\sqrt\{([\d.]+)\^2 - \(?(-?[\d.]+)\)?\^2\} (?:=|\\approx) (-?[\d.]+)[\s\S]*?h = (-?[\d.]+) - \(?(-?[\d.]+)\)? (?:=|\\approx) ([\d.]+)/);
    const [x, xM, dx, yM, R, dx2, yK, yG, yK2, h] = (m || []).slice(1).map(Number);
    const slice = m && sl.circle.slices.reduce((a, b) => (b.drive > a.drive ? b : a));
    checks.push(check(m && Math.abs(x - xM - dx) < 0.0016 && dx === dx2 && Math.abs(yM - Math.sqrt(R * R - dx * dx) - yK) < 0.004 && yK === yK2 && Math.abs(yG - yK - h) < 0.0016 && !/<sub>Gel<\/sub>/.test(text) && Math.abs(h - slice.h) < 0.0006, `${name}: Höhe der Beispiel-Lamelle aus der Kreisgleichung (${mode}, ${code}${m ? `: ${h} m` : ' – fehlt'})`));
    const [l, c, r] = code === 'de' ? ['links', 'Mitte', 'rechts'] : ['left', 'middle', 'right'];
    const sym = model.layers.length > 1 ? 'g' : 'h';
    checks.push(check(text.includes(`${sym}_{\\text{${l}}} + 4 \\cdot ${sym}_{\\text{${c}}} + ${sym}_{\\text{${r}}}}{6}`) && text.includes(code === 'de' ? '30 gleich breite' : '30 slices of equal width') === (code === 'de' || mode === 'exam') && plain(text).includes(String(sl.circle.slices.length)), `${name}: genaues Gewicht und Teilung der Lamellen (${mode}, ${code})`));
    // Wasserkraft der ebenen Fuge: jede Zeile und die Summe
    if (!(sl.wedge.U > 1e-6) || sl.wedge.atLimit) continue;
    const table = (text.match(/gb-sol-wedge-water[\s\S]*?<\/table>/) || [''])[0];
    const rows = [...table.matchAll(/<tr>((?:<td[^>]*>[^<]*<\/td>)+)<\/tr>/g)].map((t) => [...t[1].matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((q) => Number(q[1].replace('−', '-'))));
    tables++;
    const gw = sl.geometry.gammaW;
    const bad = rows.filter(([, a, b, ha, hb, U]) => Math.abs((gw * ((ha + hb) / 2) * (b - a)) / Math.cos(sl.wedge.theta * RAD) - U) > 0.02 + 0.002 * U);
    const sum = rows.reduce((s, q) => s + q[5], 0);
    checks.push(check(rows.length > 0 && !bad.length && Math.abs(sum - sl.wedge.U) < 0.006 * rows.length && text.includes('\\sum \\Delta U') === rows.length > 1, `${name}: U der ebenen Fuge aus ${rows.length} Strecken (${mode}, ${code}: ${sum.toFixed(2)} kN/m)`));
    const parts = sl.wedge.parts.filter((p) => Number.isFinite(p.U));
    checks.push(check(parts.every((p) => Math.abs(rows.filter((q) => q[0] === p.nr).reduce((s, q) => s + q[5], 0) - p.U) < 0.02), `${name}: U_i je Schicht aus denselben Zeilen (${mode}, ${code})`));
  }
  // Änderungsprüfung 25.12.2026: Das tiefgestellte h in F_h und F_h,1 ist nicht die Höhe der Lamelle. Der Kasten „Begriffe“
  // erklärte es sonst schon im Überschlag, wo es keine Lamellen gibt, und dann nicht mehr im Schritt der Lamellen
  const boxHas = (sym, tex) => termsFor('slope').some((t) => t.sym === sym && t.re.test(liftTex(tex)));
  for (const tex of ['F_h = 1.79', 'F_{h} = 1.79', 'F_{h,1} = 2.10', 'F_{\\text{h}} = 1.79', 'F_{\\text{h},1} = 2.10', 'h_S = 2.50', 'h_1 = 3.00']) checks.push(check(!boxHas('h', tex), `Begriff h (Lamelle) nicht bei ${tex}`));
  for (const tex of ['>h = y_{\\text{Gelände}} - y_{\\text{Kreis}}', 'b_i \\cdot \\gamma \\cdot h', '\\sum \\gamma_j \\cdot h_j', 'h_{\\text{links}} + 4', 'h_{\\text{left}} + 4']) checks.push(check(boxHas('h', tex), `Begriff h (Lamelle) bei ${tex}`));
  checks.push(check(tables >= 12, `Wasserkraft: ${tables} Lösungswege mit Tabelle geprüft`));

  // 8 Fundament: I(ζ) steht in „Prüfung“ offen da; mit diesen Formeln kommt J_s der App heraus
  for (const [id, strip] of [['fundament-streifen-kies', true], ['fundament-setzung-schichten', false]]) for (const code of codes) {
    const model = example(id);
    const ft = compute(model, MODULES).footing;
    const text = html(model, 'exam', code);
    const need = strip ? ['I(\\zeta) = 2 \\cdot I_E(y_K) + 2 \\cdot {I_E(b - y_K)}', 'I_E = \\dfrac{1}{2\\pi} \\left[\\arctan\\dfrac{y}{z}'] : ['I(\\zeta) = {I_E(x_K, y_K)} + {I_E(l - x_K, y_K)}', 'Q = \\dfrac{1}{x^2 + z^2}', 'R = \\sqrt{x^2 + y^2 + z^2}'];
    const open = text.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<p class="sol-note">[\s\S]*?<\/p>/g, ''); // beides blendet „Prüfung“ aus
    checks.push(check(need.every((s) => open.includes(s)) && open.includes(code === 'de' ? 'Von Hand: J' : 'By hand: read J'), `${id}: I(ζ) auch in „Prüfung“ und der Weg von Hand (${code})`));
    checks.push(check(html(model, 'explain', code).split('I_E = ').length === 2, `${id}: in „Erklärt“ stehen die Formeln einmal, zugeklappt (${code})`));
    const st = ft.settlement;
    const corner = strip ? (x, y, z) => (Math.atan(y / z) + (y * z) / (y * y + z * z)) / (2 * Math.PI) : (x, y, z) => { const rr = Math.hypot(x, y, z); return (Math.atan((x * y) / (z * rr)) + ((x * y * z) / rr) * (1 / (x * x + z * z) + 1 / (y * y + z * z))) / (2 * Math.PI); };
    const [xK, yK] = [strip ? 0 : st.kPoint * st.a, st.kPoint * st.b];
    const I = (z) => (strip ? 2 * corner(0, yK, z) + 2 * corner(0, st.b - yK, z) : corner(xK, yK, z) + corner(st.a - xK, yK, z) + corner(xK, st.b - yK, z) + corner(st.a - xK, st.b - yK, z));
    let sum = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) sum += I(((i + 0.5) * st.zs) / n) * (st.zs / n);
    checks.push(check(Math.abs(sum / st.b - st.Js) < 0.002, `${id}: J_s aus den gezeigten Formeln ${(sum / st.b).toFixed(3)} = ${st.Js.toFixed(3)}`));
  }

  // 9 Mehrere Anker: grösstes Moment unter dem Fussauflager, Tiefe des Wandfusses je Bauzustand
  const beam = (H, foot = 'zero', change = () => {}) => example('spundwand-mehrfach', (m) => { m.H = H; m.sheetPile.foot = foot; change(m); });
  // Formeln, die die Übersicht als Ergebnis neben den Titel stellt (shared/step-list.js: .sol-eq direkt im Schritt)
  const direct = (step) => { let depth = 0; let count = 0; for (const [, close, tag, attr] of step.matchAll(/<(\/?)(div|details|figure|table)\b([^>]*)>/g)) { if (close) depth--; else { if (!depth && tag === 'div' && /class="sol-eq/.test(attr)) count++; depth++; } } return count; };
  let toes = 0;
  for (const H of [8, 9, 10]) for (const foot of ['zero', 'sole']) for (const code of codes) {
    const model = beam(H, foot);
    const wall9 = compute(model, MODULES).sheet.beam;
    if (!wall9 || !Number.isFinite(wall9.Treq)) continue;
    const text = html(model, 'exam', code);
    const word = code === 'de' ? 'Grösster Wert dort: ' : 'Largest value there: ';
    const deep = Math.min(...wall9.stages.map((s) => (s.toe ? s.toe.M : 0)));
    if (foot === 'zero' && !wall9.Mstage.atToe && deep < 0) {
      toes++;
      const eqM = text.match(/M = \\dfrac\{M_\{Eph\}\}\{1\.5\} - [\s\S]*? (?:=|\\approx) (-[\d.]+)\\,\\text\{kNm\/m\}/);
      const said = nums((plain(text).split(word)[1] || '').slice(0, 12))[0];
      checks.push(check(said !== undefined && Math.abs(said + deep) < 0.006 && eqM && Math.abs(Number(eqM[1]) - deep) < 0.006, `Fussauflager, H = ${H} m: Moment darunter mit Zahl und Rechnung, ${(-deep).toFixed(2)} kNm/m (${code})`));
      // Änderungsprüfung 25.12.2026: In der Übersicht stand diese Nebenrechnung als Ergebnis von „Alle Bauzustände“
      const step = text.split('<section ').find((s) => s.includes(word)) || '';
      checks.push(check(step && !step.includes('sol-res') && direct(step) === 0 && direct('<div class="sol-eq">x</div>') === 1, `Fussauflager, H = ${H} m: Nebenrechnung steht nicht als Ergebnis in der Übersicht (${code})`));
    } else checks.push(check(!text.includes(word), `Fussauflager, H = ${H} m, ${foot}: nichts doppelt (${code})`));
    const start = text.indexOf(code === 'de' ? 'So tief muss der Wandfuss' : 'This is how deep the wall toe');
    const table = start < 0 ? '' : text.slice(start).split('</table>')[0];
    const rows = [...table.matchAll(/<tr>((?:<td[^>]*>.*?<\/td>)+)<\/tr>/g)].map((t) => [...t[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((q) => q[1]));
    const last = rows.map((q) => Number(q[3].replace(/<[^>]+>/g, '')));
    const bold = rows.filter((q) => q[3].includes('<strong>')).map((q) => Number(q[3].replace(/<[^>]+>/g, '')));
    checks.push(check(rows.length === wall9.stages.length && rows.every((q, i) => Math.abs(Number(q[1]) + Number(q[2]) - last[i]) < 0.011) && bold.length === 1 && Math.abs(bold[0] - Math.max(...last)) < 0.006 && Math.abs(bold[0] - model.H - wall9.Treq) < 0.006, `Einbindetiefe, H = ${H} m, ${foot}: Tiefe je Bauzustand, der tiefste ${bold[0]} m gibt T_erf (${code})`));
  }
  checks.push(check(toes >= 2, `Fussauflager: ${toes} Lösungswege mit eigener Zeile geprüft`));

  // 10 Stützmauer: Lage eines Dreiecks vorgerechnet (Wert wie in der Tabelle), Kohäsion im Erdwiderstand
  const walls = [['Beispiel', () => example('stuetzmauer')], ['geneigte Sohle', () => example('stuetzmauer', (m) => { m.wall.soleAngle = 6; })], ['schräge Krone', () => example('stuetzmauer', (m) => { m.wall.crownDrop = 20; })], ['Böschung dahinter', () => example('stuetzmauer-boeschung')], ['Sporn 0', () => example('stuetzmauer', (m) => { m.wall.bL = 0; })]];
  let seen = 0;
  for (const [name, make] of walls) for (const code of codes) {
    const text = html(make(), 'exam', code);
    const sections = text.split('<section ').filter((s) => s.includes(code === 'de' ? 'Beispiel Dreieck' : 'Example triangle'));
    const bad = [];
    for (const s of sections) {
      for (const m of s.matchAll(/([xy])_\{(\d+)\} = ([^=≈]*?) (?:=|\\approx) (-?[\d.]+)\\,\\text\{m\}/g)) {
        const [, axis, nr, expr, value] = m;
        const js = expr.replace(/\\dfrac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
        const calc = /^[-+*/(). \d]+$/.test(js) ? Function(`return ${js}`)() : NaN;
        const cells = [...s.matchAll(new RegExp(`data-sk="part${nr}">(.*?)</tr>`, 'g'))].flatMap((q) => [...q[1].matchAll(/<td class="num">([^<]*)<\/td>/g)].map((c) => Number(c[1].replace('−', '-'))));
        seen++;
        if (!(Math.abs(calc - Number(value)) < 0.004) || !cells.some((c) => Math.abs(c - Number(value)) < 1e-9)) bad.push(`${axis}_${nr}: ${expr} = ${value}`);
      }
    }
    checks.push(check(sections.length >= 1 && !bad.length, `Stützmauer, ${name}: Lage eines Dreiecks vorgerechnet in ${sections.length} Schritten (${code})${bad.length ? ` – ${bad.join(' | ')}` : ''}`));
  }
  checks.push(check(seen >= 30, `Stützmauer: ${seen} Zeilen x_i, y_i nachgerechnet`));
  checks.push(check(html(example('stuetzmauer'), 'exam', 'de').includes('x_{5} = 1.20 + \\dfrac{3.20}{3} = 2.267'), 'Stützmauer: x_5 = 1.20 + 3.20/3 = 2.267 m wie auf der Vorlage-Seite'));
  for (const code of codes) {
    const model = example('stuetzmauer', (m) => { for (const l of m.layers) if (l.side === 'passive') l.c = 5; });
    const line = html(model, 'exam', code).match(/E_\{\\text\{ph1\},c\} = 2 \\cdot c \\cdot \\sqrt\{K_\{\\text\{ph1\}\}\} \\cdot h = 2 \\cdot ([\d.]+) \\cdot \\sqrt\{([\d.]+)\} \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/);
    checks.push(check(line && Math.abs(2 * Number(line[1]) * Math.sqrt(Number(line[2])) * Number(line[3]) - Number(line[4])) < 0.006, `Stützmauer: Kohäsion im Erdwiderstand E_ph,c = 2 · c · √K_ph · h vorgerechnet (${code})`));
  }
  return { title: 'Fehlende Formeln (Vorlage-Seite Nr. 7 bis 10)', checks };
}

export function testGroups() {
  return [earthGroup(), slopeGroup(), wallGroup(), footingGroup(), photoGroup(), messageGroup(), symbolGroup(), originGroup(), decisionGroup(), formulaGroup(), commonGroup()];
}
