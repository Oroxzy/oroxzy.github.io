// Tests: Lösungsweg Böschung (solution-slope.js). Läuft ohne DOM.
// Geprüft wird je Fall in allen drei Stufen (Übersicht, Prüfung, Erklärt) und in beiden Sprachen: HTML ohne
// NaN/undefined, Schrittzahl und Nummern, alle fünf Abschnitte in der Reihenfolge des Schemas, Lamellenzeilen =
// circle.slices.length, Urteil ✓/✗ = sl.verdict.ok (nur im Nachweis), F im Nachweis = sl.F gerundet, Σ resist/Σ drive
// im Text passt zu F, why() nur im Erklärmodus, englisch ohne deutsche Umlaute.
// Fälle: von Hand gebaute SL-Objekte nach Schema (Form und Randfälle) und die drei Böschungsbeispiele aus
// examples.js mit dem echten computeSlope (fehlt slope.js, überspringen sich diese Tests mit Hinweis).
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { slopeSolution, SLOPE_PARTS } from './solution-slope.js';
import { partTitle, PART_KEYS } from './solution-parts.js';
import { verdictOf } from './solution-ui.js';
import { verdictTexts } from './verdict.js';
import { unhold } from './solution-sheet.js';
import { fixed } from '../shared/format.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const MODES = ['overview', 'exam', 'explain'];
const LANGS = ['de', 'en'];
const DEG = Math.PI / 180;

// ---------- HTML lesen ----------

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// TeX aller Formel- und Ergebniszeilen (Node: tex() gibt <code>…</code>), ohne die \mathord-Klammern von hold()
function texLines(html) {
  const out = [];
  const re = /<div class="(sol-res|sol-eq)[^"]*"><code>([\s\S]*?)<\/code><\/div>/g;
  let m;
  while ((m = re.exec(html))) out.push({ cls: m[1], tex: unhold(decode(m[2])) });
  return out;
}

const sectionsOf = (html) => html.match(/<section class="sol-step">[\s\S]*?<\/section>/g) || [];
const partsOf = (html) => [...html.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
const digitsOf = (text) => (String(text).split('.')[1] || '').length;

// Wert F im Nachweis: „F_{\min} = F_{\text{…}} = \underline{\underline{X}}“
function proofValue(html) {
  for (const { tex } of texLines(html)) {
    const m = tex.match(/^F_\{\\min\} = F_\{\\text\{[^}]*\}\} = \\underline\{\\underline\{(-?[\d.]+)\}\}/);
    if (m) return m[1];
  }
  return null;
}

// Σ resist / Σ drive im Schritt „Iteration und Sicherheit“: „F_{\text{…}} = \dfrac{\sum …}{\sum …} = \dfrac{a}{b} = X“
function sumRatio(html) {
  for (const { tex } of texLines(html)) {
    const m = tex.match(/^F_\{\\text\{[^}]*\}\} = \\dfrac\{\\sum [^]*?\} = \\dfrac\{(-?[\d.]+)\}\{(-?[\d.]+)\} (=|\\approx) \\underline\{\\underline\{(-?[\d.]+)\}\}/);
    if (m) return { a: m[1], b: m[2], rel: m[3], value: m[4] };
  }
  return null;
}

// ---------- SL von Hand (Schema docs/web/schema-boeschung.md) ----------

const groundAt = (g, x) => (x <= -g.L ? 0 : x >= 0 ? g.H : ((x + g.L) * g.H) / g.L);

// Gewicht einer Bodensäule zwischen yB und yG (Gesamtwichte) je Meter Breite
function column(layers, yB, yG) {
  let w = 0;
  for (const l of layers) {
    const hi = Math.min(yG, l.yTop);
    const lo = Math.max(yB, l.yBottom === null ? -Infinity : l.yBottom);
    if (hi > lo) w += l.gamma * (hi - lo);
  }
  return w;
}
const layerAt = (layers, y) => layers.find((l) => y <= l.yTop + 1e-9 && (l.yBottom === null || y > l.yBottom)) || layers[layers.length - 1];

function handSlope(options = {}) {
  const o = {
    H: 6, beta: 33.69, Freq: 1.3, n: 8, q: 0, qDist: 0, qWidth: null, water: null, atLimit: false,
    layers: [{ h: 3, gamma: 19, phi: 30, c: 5 }, { h: 5, gamma: 20, phi: 27.5, c: 8 }],
    ...options,
  };
  const H = o.H;
  const beta = o.beta;
  const L = H / Math.tan(beta * DEG);
  const xMin = -L - 2 * H;
  const xMax = 3 * H;
  const ground = [{ x: xMin, y: 0 }, { x: -L, y: 0 }, { x: 0, y: H }, { x: xMax, y: H }];
  let z = 0;
  const layers = o.layers.map((l, i) => {
    const yTop = H - z;
    z += l.h;
    return { id: i, nr: i + 1, yTop, yBottom: i === o.layers.length - 1 ? null : H - z, gamma: l.gamma, phi: l.phi, c: l.c };
  });
  let water = null;
  if (o.water && o.water.kind === 'level') {
    const yw = H - o.water.depth;
    water = { kind: 'level', depth: o.water.depth, line: [{ x: xMin, y: Math.min(yw, 0) }, { x: xMax, y: yw }] };
  } else if (o.water && o.water.kind === 'parallel') {
    water = { kind: 'parallel', depth: o.water.depth, line: ground.map((p) => ({ x: p.x, y: p.y - o.water.depth })) };
  }
  const load = o.q > 0 ? { q: o.q, x1: o.qDist, x2: o.qWidth === null ? xMax : o.qDist + o.qWidth } : null;
  const geometry = {
    H, beta, L, n: L / H, toe: { x: -L, y: 0 }, crest: { x: 0, y: H }, xMin, xMax, yMin: -H,
    ground, layers, water, load, gammaW: 10, minWidth: Math.max(1, 0.5 * H),
  };
  const waterY = (x) => {
    if (!water) return -Infinity;
    if (water.kind === 'parallel') return groundAt(geometry, x) - water.depth;
    return Math.min(H - water.depth, groundAt(geometry, x));
  };

  // unendlich lange Böschung
  const tb = Math.tan(beta * DEG);
  const rows = [];
  let governing = null;
  layers.forEach((l, i) => {
    if (!(i === 0 || l.yTop > 0)) return;
    const base = Math.tan(l.phi * DEG) / tb;
    const row = { id: l.id, nr: l.nr, phi: l.phi, gamma: l.gamma, c: l.c, Fdry: base, Fwet: (1 - 10 / l.gamma) * base, m: null, Fm: null };
    if (water && water.kind === 'parallel' && i === 0 && layers.length > 1) {
      const h1 = l.yTop - l.yBottom;
      row.m = Math.max(0, Math.min(1, (h1 - water.depth) / h1));
      row.Fm = (1 - (row.m * 10) / l.gamma) * base;
    }
    let use = 'dry';
    if (water && water.kind === 'parallel') use = row.m !== null ? 'm' : 'wet';
    else if (water && H - water.depth > Math.max(0, l.yBottom === null ? 0 : l.yBottom)) use = 'wet';
    row.case = use;
    row.F = use === 'm' ? row.Fm : use === 'wet' ? row.Fwet : row.Fdry;
    rows.push(row);
    if (!governing || row.F < governing.F) governing = { id: row.id, nr: row.nr, case: use, F: row.F };
  });
  const infinite = { rows, beta, governing };

  // Starrkörper: Dreieck Fuss – Kante – Austritt, Gewicht in waagrechten Streifen
  const theta = o.atLimit ? beta - 1e-5 : 0.65 * beta;
  const tt = Math.tan(theta * DEG);
  const st = Math.sin(theta * DEG);
  const ct = Math.cos(theta * DEG);
  const xe = -L + H / tt;
  let G = 0;
  const strips = [];
  for (const l of layers) {
    const hi = Math.min(H, l.yTop);
    const lo = Math.max(0, l.yBottom === null ? 0 : l.yBottom);
    if (hi - lo <= 1e-12) continue;
    const Gi = (l.gamma * xe * (hi * hi - lo * lo)) / (2 * H);
    G += Gi;
    strips.push({ l, hi, lo });
  }
  const P = load ? load.q * Math.max(0, Math.min(load.x2, xe) - Math.max(load.x1, 0)) : 0;
  const U = water ? 0.1 * G : 0;
  const N = (G + P) * ct - U;
  const T = (G + P) * st;
  const lTot = H / st;
  let Rw = 0;
  const parts = strips.map(({ l, hi, lo }) => {
    const li = (hi - lo) / st;
    const Ni = (N * li) / lTot;
    const Ri = Math.max(0, Ni) * Math.tan(l.phi * DEG) + l.c * li;
    Rw += Ri;
    return { id: l.id, nr: l.nr, l: li, c: l.c, phi: l.phi, N: Ni, R: Ri };
  });
  const Fw = Rw / T;
  const scan = [];
  for (let t = 5; t < beta; t++) scan.push({ theta: t, F: Fw * (1 + ((t - theta) / 10) ** 2) });
  const wedge = { theta: o.atLimit ? beta : theta, F: Fw, exit: { x: xe, y: H }, l: lTot, G, P, U, N, T, R: Rw, parts, atLimit: o.atLimit, scan };

  // Gleitkreis durch den Fuss, Eintritt auf der Krone; n gleich breite Lamellen, Bishop wie im Schema
  const xc = -L / 2;
  const yc = 1.6 * H;
  const R = Math.hypot(-L - xc, 0 - yc);
  const xEntry = xc + Math.sqrt(R * R - (H - yc) ** 2);
  const b = (xEntry + L) / o.n;
  const raw = [];
  for (let i = 0; i < o.n; i++) {
    const xL = -L + i * b;
    const xR = xL + b;
    const xM = (xL + xR) / 2;
    const yG = groundAt(geometry, xM);
    const yB = yc - Math.sqrt(R * R - (xM - xc) ** 2);
    const W = column(layers, yB, yG) * b;
    const Pi = load ? load.q * Math.max(0, Math.min(xR, load.x2) - Math.max(xL, load.x1)) : 0;
    const u = water ? 10 * Math.max(0, waterY(xM) - yB) : 0;
    const Ui = u * b;
    const lay = layerAt(layers, yB);
    const sinA = (xM - xc) / R;
    const cosA = Math.sqrt(1 - sinA * sinA);
    const tp = Math.tan(lay.phi * DEG);
    raw.push({
      i: i + 1, xL, xR, xM, b, yG, yB, h: yG - yB, alpha: Math.asin(sinA) / DEG, sinA, cosA, W, P: Pi, u, U: Ui,
      id: lay.id, nr: lay.nr, phi: lay.phi, c: lay.c, num: lay.c * b + Math.max(0, W + Pi - Ui) * tp, drive: (W + Pi) * sinA, tp,
    });
  }
  const sumDrive = raw.reduce((s, r) => s + r.drive, 0);
  const resistAt = (F) => raw.reduce((s, r) => s + r.num / (r.cosA + (r.sinA * r.tp) / F), 0);
  const shear = raw.some((r) => r.c > 0 || r.tp > 0);
  let F = 0;
  const iterations = [];
  if (shear) {
    F = 1.5;
    iterations.push(F);
    for (let it = 0; it < 100; it++) {
      const next = resistAt(F) / sumDrive;
      if (Math.abs(next - F) <= 1e-6 * Math.max(1, next)) {
        F = next;
        iterations.push(F);
        break;
      }
      F = 0.5 * (F + next);
      iterations.push(F);
    }
  }
  const Fm = shear ? F : 1;
  const slices = raw.map(({ tp, ...r }) => {
    const mAlpha = r.cosA + (r.sinA * tp) / Fm;
    return { ...r, mAlpha, resist: r.num / mAlpha };
  });
  const sums = {
    W: slices.reduce((s, r) => s + r.W, 0), P: slices.reduce((s, r) => s + r.P, 0), U: slices.reduce((s, r) => s + r.U, 0),
    drive: sumDrive, resist: slices.reduce((s, r) => s + r.resist, 0),
  };
  const circle = {
    F, center: { x: xc, y: yc }, R, entry: { x: xEntry, y: H }, exit: { x: -L, y: 0 }, slices, iterations, sums,
    arc: [{ x: -L, y: 0 }, { x: xEntry, y: H }],
    search: { tested: 120, valid: 97, grid: { xMin: -L, xMax: 0, yMin: H, yMax: 3 * H, rMin: H, rMax: 4 * H } },
  };
  const warnings = [];
  if (water && water.kind === 'level' && H - water.depth > 0) warnings.push({ code: 'slWaterAboveToe', params: {} });
  if (rows.some((r) => r.c > 0)) warnings.push({ code: 'slInfiniteNoCohesion', params: {} });
  if (rows.some((r) => r.c === 0 && r.phi > 0)) warnings.push({ code: 'slShallowC0', params: { minWidth: geometry.minWidth } });
  if (F < 1) warnings.push({ code: 'slFBelowOne', params: { F } });
  if (F < o.Freq) warnings.push({ code: 'slFBelowReq', params: { F, Freq: o.Freq } });
  const model = { mode: 'slope', H, q: o.q, gws: o.water ? o.water.depth : null, slope: { angle: beta, qDist: o.qDist, qWidth: o.qWidth, water: o.water ? o.water.kind : 'level', Freq: o.Freq } };
  return {
    model,
    sl: {
      ok: true, errors: [], warnings, geometry, infinite, wedge, circle,
      Freq: o.Freq, F, governs: 'circle', verdict: { F, Freq: o.Freq, ok: F >= o.Freq },
    },
  };
}

const HAND = [
  { name: 'von Hand: zwei Schichten, trocken', ...handSlope() },
  { name: 'von Hand: c = 0, Hangwasser, Auflast, Rand θ → β', ...handSlope({ layers: [{ h: 2, gamma: 20, phi: 32, c: 0 }, { h: 8, gamma: 21, phi: 30, c: 0 }], water: { kind: 'parallel', depth: 1 }, q: 10, qDist: 1, qWidth: 3, atLimit: true, Freq: 1.5, n: 12 }) },
  { name: 'von Hand: weicher Boden, GWS über dem Fuss, Auflast unbegrenzt (F < 1)', ...handSlope({ layers: [{ h: 10, gamma: 18, phi: 12, c: 2 }], water: { kind: 'level', depth: 2 }, q: 10, qDist: 0, Freq: 1.3 }) },
  { name: 'von Hand: ohne Scherwiderstand (F = 0)', ...handSlope({ layers: [{ h: 10, gamma: 18, phi: 0, c: 0 }], Freq: 1.3 }) },
];

// ---------- Prüfungen eines Falls ----------

// Alle Formprüfungen für ein SL in allen Stufen und beiden Sprachen (decimals 2); dazu in „Prüfung“ die Stellen
// 0, 1, 3 und 4 für F und Σ resist/Σ drive
function caseChecks(name, model, sl) {
  const checks = [];
  const keep = lang();
  const nSlices = sl.circle.slices.length;
  const ok = Boolean(sl.verdict.ok);
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const stepCounts = [];
      for (const mode of MODES) {
        for (const decimals of mode === 'exam' ? [0, 1, 2, 3, 4] : [2]) {
          const tag = `${name} [${lng}, ${mode}, ${decimals} St.]`;
          let out;
          try {
            out = slopeSolution(model, sl, { mode, decimals, start: 1, lang: lng, sketch: { style: 'simple' } });
          } catch (error) {
            checks.push(check(false, `${tag}: Ausnahme ${error && error.stack ? error.stack : error}`));
            continue;
          }
          const html = String(out && out.html);
          const secs = sectionsOf(html);
          const bad = html.match(/NaN|undefined|\bnull\b|\[object|Infinity/);
          const d = Math.max(2, decimals);
          // ohne Hinweisschritt (catch in slopeSolution): alle neun Schritte
          checks.push(check(!bad && secs.length >= 9, `${tag}: HTML ohne NaN/undefined, ${secs.length} Schritte${bad ? ` – gefunden „${bad[0]}“` : ''}`));
          const nums = secs.map((s) => Number((s.match(/<span class="sol-num">(\d+)<\/span>/) || [])[1]));
          checks.push(check(out.steps === secs.length && nums.every((n, i) => n === i + 1), `${tag}: steps = ${out.steps} = Anzahl Schritte, Nummern 1 … n`));
          if (decimals === 2) stepCounts.push(out.steps);
          const parts = partsOf(html);
          checks.push(check(JSON.stringify(parts) === JSON.stringify(SLOPE_PARTS), `${tag}: Abschnitte ${parts.join(', ')}`));
          const rows = (html.match(/<tr data-slice="\d+">/g) || []).length;
          const inDetails = /<details class="sol-details gb-sol-slices-box">[\s\S]*?<tr data-slice=/.test(html);
          checks.push(check(rows === nSlices && inDetails === (mode === 'overview'), `${tag}: ${rows} Lamellenzeilen = ${nSlices}, ${mode === 'overview' ? 'zugeklappt' : 'offen'}`));
          const last = secs[secs.length - 1] || '';
          const rest = html.slice(0, html.lastIndexOf(last));
          checks.push(check(verdictOf(last) === (ok ? 'ok' : 'bad') && verdictOf(rest) === '', `${tag}: Urteil ${ok ? '✓' : '✗'} nur im Nachweis (${verdictOf(last) || 'keins'})`));
          const shown = proofValue(last);
          const want = verdictTexts(sl.verdict.F, sl.verdict.Freq, ok, d, 'ge', 'exact').value;
          checks.push(check(shown !== null && shown === want && digitsOf(shown) >= d && shown === fixed(sl.F, digitsOf(shown)), `${tag}: F im Nachweis ${shown} = sl.F gerundet (${want})`));
          const ratio = sumRatio(html);
          let ratioOk = false;
          if (ratio) {
            const a = Number(ratio.a);
            const b = Number(ratio.b);
            const tolA = 0.5 * 10 ** -digitsOf(ratio.a);
            const tolB = 0.5 * 10 ** -digitsOf(ratio.b);
            const tol = tolA / Math.abs(b) + (Math.abs(a) * tolB) / (b * b) + 1e-5 * Math.max(1, sl.F) + 1e-9;
            ratioOk = Math.abs(a / b - sl.F) <= tol && ratio.value === shown && (ratio.rel === '=') === (fixed(a / b, digitsOf(ratio.value)) === ratio.value);
          }
          checks.push(check(ratioOk, `${tag}: Σ resist / Σ drive = ${ratio ? `${ratio.a}/${ratio.b} ${ratio.rel} ${ratio.value}` : '(fehlt)'} passt zu F = ${fixed(sl.F, 4)}`));
          const hasWhy = html.includes('class="why"');
          checks.push(check(hasWhy === (mode === 'explain'), `${tag}: „Warum?“ nur im Erklärmodus`));
          if (lng === 'en') {
            const umlaut = html.match(/[^<>]{0,30}[äöüÄÖÜß][^<>]{0,30}/);
            checks.push(check(!umlaut, `${tag}: englisch ohne deutsche Wörter${umlaut ? ` – „${umlaut[0]}“` : ''}`));
          }
        }
      }
      checks.push(check(stepCounts.every((n) => n === stepCounts[0]), `${name} [${lng}]: dieselben Schritte in allen Stufen (${stepCounts.join(', ')})`));
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Randfälle von Hand: Inhalt der einzelnen Schritte
function contentChecks() {
  const checks = [];
  const keep = lang();
  setLanguage('de', { store: false });
  try {
    const texts = HAND.map((h) => slopeSolution(h.model, h.sl, { mode: 'explain', decimals: 2 }).html);
    const [two, limit, soft, none] = texts;
    checks.push(check(/R = \\sum R_i = /.test(texLines(two).map((l) => l.tex).join('\n')), 'Zwei Schichten: R = Σ R_i aus der Tabelle der Abschnitte'));
    checks.push(check(/G = \\sum G_i = /.test(texLines(two).map((l) => l.tex).join('\n')) && two.includes('gb-sol-wedge-bands'), 'Zwei Schichten: G = Σ G_i aus den Trapezen des Keils'));
    checks.push(check(texLines(limit).some((l) => l.tex.includes('\\lim_{\\theta \\to \\beta}')) && limit.includes('Rand θ → β'), 'Rand θ → β: Grenzwert statt Nullen'));
    checks.push(check(texLines(limit).some((l) => /^F_\{m\}/.test(l.tex) || /^F_\{m,1\}/.test(l.tex)) && texLines(limit).some((l) => /^m = /.test(l.tex)), 'Hangwasser: Fall m mit m = (h₁ − d)/h₁'));
    checks.push(check(limit.includes('Ohne Kohäsion nähern sich flache Kreise'), 'c = 0: Hinweis zu flachen Kreisen (slShallowC0)'));
    checks.push(check(texLines(soft).some((l) => /^P = q \\cdot b_\{\\text\{P\}\}/.test(l.tex)) && soft.includes('nach rechts unbegrenzt'), 'Auflast unbegrenzt: P = q · b_P auf dem Keil'));
    checks.push(check(!texLines(limit).some((l) => /^[GNT] = .*\d/.test(l.tex)), 'Rand θ → β: keine Zeilen G, N, T mit Zahlen (nur Nullen)'));
    checks.push(check(texLines(limit).some((l) => /W_i \+ P_i - U_i/.test(l.tex)), 'Hangwasser und Auflast: Z_i mit W_i + P_i − U_i'));
    checks.push(check(texLines(soft).some((l) => /^y_w = H - z_\{\\text\{GWS\}\}/.test(l.tex)) && soft.includes('tritt an der Böschung aus'), 'GWS über dem Fuss: y_w und Hinweis (slWaterAboveToe)'));
    checks.push(check(soft.includes('F &lt; 1') || soft.includes('F < 1'), 'F < 1: Hinweis „rechnerisch nicht standsicher“ (slFBelowOne)'));
    checks.push(check(soft.includes('Kohäsion bleibt im Überschlag unberücksichtigt'), 'c > 0: Hinweis zur Kohäsion im Überschlag (slInfiniteNoCohesion)'));
    // Prüfung der Oberfläche 07.12.2026: Verständlichkeit
    checks.push(check(soft.includes('Warum ohne Kohäsion?') && !limit.includes('Warum ohne Kohäsion?'), 'c > 0: „Warum ohne Kohäsion?“ im Erklärmodus, bei c = 0 nicht'));
    {
      const low = HAND.map((h, i) => ({ h, html: texts[i] })).filter(({ h }) => h.sl.infinite && h.sl.infinite.governing && (h.sl.infinite.rows || []).some((r) => r.c > 0));
      const okLow = low.every(({ h, html }) => html.includes('obwohl die Böschung hält') === (h.sl.infinite.governing.F < 1));
      checks.push(check(low.length > 0 && okLow, 'c > 0: „Überschlag kann unter 1 liegen, obwohl die Böschung hält“ genau dann, wenn F_∞ < 1'));
    }
    checks.push(check(texts.filter((html, i) => HAND[i].sl.verdict).every((html) => html.includes('kleinste Sicherheit aller untersuchten Kreise')), 'Nachweis: F_min als kleinste Sicherheit aller untersuchten Kreise erklärt'));
    {
      // Schritttitel wiederholen den Abschnittstitel nicht („Unendlich lange Böschung“ stand zweimal untereinander)
      const stepTitles = [...two.matchAll(/<h3><span class="sol-num">\d+<\/span>([\s\S]*?)<\/h3>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
      const partTitles = [...two.matchAll(/<h3 class="sol-part[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
      checks.push(check(stepTitles.length === 9 && partTitles.length === 5 && !stepTitles.some((t) => partTitles.includes(t)) && stepTitles.includes('Sicherheit im Überschlag') && !stepTitles.some((t) => t.startsWith('Unendlich lange Böschung')),
        `Schritt „Sicherheit im Überschlag“ statt Wiederholung des Abschnittstitels (${stepTitles.length} Schritte)`));
    }
    checks.push(check(none.includes('nichts zu iterieren') && proofValue(sectionsOf(none).pop() || '') === '0.00', 'Ohne Scherwiderstand: F = 0, keine Iteration'));
    checks.push(check(!two.includes('U = u·b') && !two.includes('<th class="num">P</th>'), 'Ohne Wasser und Auflast: keine Spalten P und U in der Lamellentabelle'));
    // Schrittnummern ab start
    const from5 = slopeSolution(HAND[0].model, HAND[0].sl, { mode: 'exam', decimals: 2, start: 5 });
    const first = (from5.html.match(/<span class="sol-num">(\d+)<\/span>/) || [])[1];
    const plain = slopeSolution(HAND[0].model, HAND[0].sl, { mode: 'exam', decimals: 2 });
    checks.push(check(first === '5' && from5.steps === plain.steps, `start = 5: erster Schritt ${first}, steps ${from5.steps} = ${plain.steps}`));
    // kein Ergebnis bzw. kein Kreis: Hinweis statt Ausnahme
    let empty;
    let noCircle;
    try {
      empty = slopeSolution(HAND[0].model, null, { mode: 'exam' });
      noCircle = slopeSolution(HAND[0].model, { ok: false, errors: [{ code: 'slNoCircle', params: {} }], warnings: [], geometry: HAND[0].sl.geometry, circle: null }, { mode: 'exam' });
    } catch (error) {
      empty = null;
    }
    checks.push(check(empty && empty.steps === 1 && sectionsOf(empty.html).length === 1, 'Ohne Ergebnis: ein Hinweisschritt'));
    checks.push(check(noCircle && noCircle.steps === 1 && noCircle.html.includes('Noch nicht berechenbar'), 'Ohne Kreis (ok = false): ein Hinweisschritt mit den Fehlern'));
    // kaputtes Teilergebnis: Hinweis statt Absturz, was schon steht, bleibt
    const broken = { ...HAND[0].sl, circle: { ...HAND[0].sl.circle, slices: [null] } };
    let crash = null;
    try {
      crash = slopeSolution(HAND[0].model, broken, { mode: 'exam' });
    } catch (error) {
      crash = null;
    }
    checks.push(check(crash && crash.html.includes('liess sich nicht erstellen') && crash.steps >= 2, 'Kaputtes Teilergebnis: Hinweis statt Ausnahme, die Schritte davor bleiben'));
    // Abschnittstitel
    const titles = { slopeGeo: ['Böschung und Boden', 'Slope and soil'], slopeInf: ['Unendlich lange Böschung', 'Infinite slope'], slopeWedge: ['Starrkörper', 'Rigid body'], slopeCircle: ['Gleitkreis nach Bishop', 'Slip circle by Bishop'], slopeProof: ['Nachweis', 'Check'] };
    const de = SLOPE_PARTS.every((k) => partTitle(k) === titles[k][0]);
    setLanguage('en', { store: false });
    const en = SLOPE_PARTS.every((k) => partTitle(k) === titles[k][1]);
    checks.push(check(de && en && SLOPE_PARTS.every((k) => PART_KEYS.includes(k)), 'Abschnittstitel der Böschung in solution-parts.js (DE und EN)'));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Prüfung der Prüfung: ein falsches Urteil oder ein anderes F fällt auf
function selfChecks() {
  const h = HAND[0];
  const out = slopeSolution(h.model, h.sl, { mode: 'exam', decimals: 2 }).html;
  const flipped = slopeSolution(h.model, { ...h.sl, verdict: { ...h.sl.verdict, ok: !h.sl.verdict.ok } }, { mode: 'exam', decimals: 2 }).html;
  const lastOf = (html) => sectionsOf(html).pop() || '';
  return [
    check(verdictOf(lastOf(out)) !== verdictOf(lastOf(flipped)), 'Selbstprüfung: das Urteil folgt sl.verdict.ok'),
    check(proofValue(lastOf(out)) !== null && sumRatio(out) !== null, 'Selbstprüfung: F im Nachweis und Σ resist/Σ drive werden gefunden'),
  ];
}

export async function testGroups() {
  const groups = [];
  for (const h of HAND) groups.push({ title: `Lösungsweg Böschung – ${h.name}`, checks: caseChecks(h.name, h.model, h.sl) });
  groups.push({ title: 'Lösungsweg Böschung – Randfälle und Inhalt', checks: contentChecks().concat(selfChecks()) });

  // echte Rechnung mit den Beispielen
  let core = null;
  try {
    core = await import('./slope.js');
  } catch (error) {
    core = null;
  }
  const examples = EXAMPLES.filter((ex) => ex.group === 'slope');
  if (!core || typeof core.computeSlope !== 'function') {
    groups.push({ title: 'Lösungsweg Böschung – Beispiele', checks: [check(true, 'js/slope.js fehlt noch: Tests mit computeSlope übersprungen')] });
    return groups;
  }
  const checks = [check(examples.length === 3, `${examples.length} Böschungsbeispiele in examples.js`)];
  for (const ex of examples) {
    const model = sanitizeModel(clone(ex.model));
    const sl = core.computeSlope(model);
    if (!sl || !sl.ok || !sl.circle) {
      checks.push(check(false, `${ex.id}: computeSlope ohne Kreis (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    checks.push(...caseChecks(ex.id, model, sl));
  }
  groups.push({ title: 'Lösungsweg Böschung – Beispiele mit computeSlope', checks });
  return groups;
}
