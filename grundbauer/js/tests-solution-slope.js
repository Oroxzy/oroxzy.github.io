// Tests: Lösungsweg Böschung (solution-slope.js). Läuft ohne DOM.
// Geprüft wird je Fall in allen drei Stufen (Übersicht, Prüfung, Erklärt) und in beiden Sprachen: HTML ohne
// NaN/undefined, Schrittzahl und Nummern, alle fünf Abschnitte in der Reihenfolge des Schemas, Lamellenzeilen =
// circle.slices.length, Urteil ✓/✗ = sl.verdict.ok (nur im Nachweis), F im Nachweis = sl.F gerundet, Σ resist/Σ drive
// im Text passt zu F, why() nur im Erklärmodus, englisch ohne deutsche Umlaute.
// Fälle: von Hand gebaute SL-Objekte nach Schema (Form und Randfälle), die Böschungsbeispiele aus examples.js und
// eigene Böschungen mit Bermen mit dem echten computeSlope (fehlt slope.js, überspringen sich diese Tests mit Hinweis).
// Bermen: Teile (h_i, n_i, L_i) und L als Summe, β je Schicht im Überschlag, Austritt der Fuge auf einer Berme
// (l = y_e / sin θ), Keilgewicht in Streifen, b_min aus dem niedrigsten Teil; ohne Bermen bleibt das HTML gleich.
// Bemessungswerte nach SIA 267 (slope.method = 'sia267'): Schritt mit φ_d, c_d, γ_Q als eigene Zeile und q_d, danach
// überall φ_d, c_d, q_d und Index d an den Sicherheiten, Nachweis F_d ≥ 1.00; Kap. 9 (Standard) bleibt Zeichen für
// Zeichen gleich, ob method fehlt oder 'char' ist (Rechnung, Lösungsweg, Ergebniskarte, Kopfzeile, Skizze).
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone, emptyModel } from './model.js';
import { slopeSolution, SLOPE_PARTS } from './solution-slope.js';
import { partTitle, PART_KEYS } from './solution-parts.js';
import { verdictOf } from './solution-ui.js';
import { verdictTexts } from './verdict.js';
import { unhold, plainNum } from './solution-sheet.js';
import { fixed } from '../shared/format.js';
import { slopeHtml, statusOf } from './app.js';
import { drawSlopeFigure } from './slope-figure.js';
import { selfCheckTargets } from './self-check.js';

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

// Wert F im Nachweis: „F_{\min} = F_{\text{…}} = \underline{\underline{X}}“, mit Bemessungswerten (SIA 267)
// „F_{d} = F_{\text{…},d} = …“
function proofValue(html) {
  for (const { tex } of texLines(html)) {
    const m = tex.match(/^F_\{(?:\\min|d)\} = F_\{\\text\{[^}]*\}(?:,d)?\} = \\underline\{\\underline\{(-?[\d.]+)\}\}/);
    if (m) return m[1];
  }
  return null;
}

// Σ resist / Σ drive im Schritt „Iteration und Sicherheit“: „F_{\text{…}} = \dfrac{\sum …}{\sum …} = \dfrac{a}{b} = X“
function sumRatio(html) {
  for (const { tex } of texLines(html)) {
    const m = tex.match(/^F_\{\\text\{[^}]*\}(?:,d)?\} = \\dfrac\{\\sum [^]*?\} = \\dfrac\{(-?[\d.]+)\}\{(-?[\d.]+)\} (=|\\approx) \\underline\{\\underline\{(-?[\d.]+)\}\}/);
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

// ---------- Bermen ----------

// Ohne Bermen genau wie bisher: Teile (einer) und leere Bermen sowie row.beta im SL ändern das HTML nicht
function noBermChecks() {
  const checks = [];
  const keep = lang();
  try {
    for (const h of HAND) {
      const g = h.sl.geometry;
      const plain = {
        ...h.sl,
        geometry: { ...g, parts: [{ nr: 1, y0: 0, y1: g.H, h: g.H, beta: g.beta, n: g.n, x0: -g.L, x1: 0 }], berms: [] },
        infinite: { ...h.sl.infinite, rows: h.sl.infinite.rows.map((r) => ({ ...r, beta: g.beta })) },
      };
      let same = true;
      for (const lng of LANGS) {
        setLanguage(lng, { store: false });
        for (const mode of MODES) {
          const a = slopeSolution(h.model, h.sl, { mode, decimals: 2 }).html;
          const b = slopeSolution(h.model, plain, { mode, decimals: 2 }).html;
          if (a !== b) same = false;
        }
      }
      checks.push(check(same, `${h.name}: mit parts = [ein Teil], berms = [] und row.beta dasselbe HTML (DE/EN, alle Stufen)`));
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Böschungen mit Bermen: eigene, frei gewählte Werte; je Fall, was er zeigen soll (expect)
const bermLayer = (id, h, gamma, phi, c) => ({ id, side: 'active', h, gamma, phi, c, ME: null });
function bermModel(base, layers, slope) {
  const m = emptyModel();
  Object.assign(m, { mode: 'slope', q: 0, gws: null }, base);
  m.layers = layers;
  m.slope = { ...m.slope, ...slope };
  return sanitizeModel(m);
}
const BERM_CASES = [
  {
    name: 'Bermen: eine Berme (H = 6 m, β = 40°, z = 3 m, b = 2 m, darüber 50°)',
    expect: { berms: 1, circleExitBerm: 1 },
    model: () => bermModel({ H: 6 }, [bermLayer(0, 6, 20, 30, 5)], { angle: 40, Freq: 1.3, berms: [{ z: 3, b: 2, angle: 50 }] }),
  },
  {
    name: 'Bermen: zwei Bermen (eine wie β), GWS, Auflast, zwei Schichten mit eigenem β',
    expect: { berms: 2, rowBetasDiffer: true },
    model: () => bermModel({ H: 9, q: 15, gws: 6 }, [bermLayer(0, 4, 19, 32, 3), bermLayer(1, 8, 20, 26, 10)], { angle: 35, qDist: 1, qWidth: 3, water: 'level', Freq: 1.4, berms: [{ z: 3, b: 1.5, angle: null }, { z: 6, b: 2, angle: 45 }] }),
  },
  {
    name: 'Bermen: breite Berme, Fuge tritt auf der Berme aus',
    expect: { berms: 1, wedgeExitBerm: 1 },
    model: () => bermModel({ H: 7 }, [bermLayer(0, 3, 19, 34, 4), bermLayer(1, 8, 20, 32, 8)], { angle: 48, Freq: 1.1, berms: [{ z: 5, b: 6, angle: null }] }),
  },
  {
    name: 'Bermen: c = 0, Fuge am Rand θ → β des untersten Teils',
    expect: { berms: 1, atLimit: true },
    model: () => bermModel({ H: 6 }, [bermLayer(0, 2, 20, 35, 0), bermLayer(1, 6, 20, 30, 0)], { angle: 30, Freq: 1.3, berms: [{ z: 2, b: 1, angle: 45 }] }),
  },
  {
    name: 'Bermen: zwei Bermen, Hangwasser',
    expect: { berms: 2 },
    model: () => bermModel({ H: 8, gws: 1 }, [bermLayer(0, 2.5, 20, 32, 2), bermLayer(1, 10, 21, 30, 12)], { angle: 30, water: 'parallel', Freq: 1.3, berms: [{ z: 2.5, b: 1.5, angle: 35 }, { z: 5.5, b: 2, angle: 40 }] }),
  },
];

const nearly = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const onBerm = (g, p) => (p ? (g.berms || []).find((b) => nearly(p.y, b.y) && p.x >= b.xL - 1e-6 && p.x <= b.xR + 1e-6) || null : null);

// Inhalt der Schritte mit Bermen (deutsch, Erklärt)
function bermChecks(name, model, sl, expect) {
  const checks = [];
  const keep = lang();
  setLanguage('de', { store: false });
  try {
    const g = sl.geometry;
    const w = sl.wedge;
    const c = sl.circle;
    const html = slopeSolution(model, sl, { mode: 'explain', decimals: 2 }).html;
    const secs = sectionsOf(html);
    const texOf = (i) => texLines(secs[i] || '').map((l) => l.tex);
    // der Fall zeigt, was er zeigen soll
    const parts = Array.isArray(g.parts) ? g.parts : [];
    const berms = Array.isArray(g.berms) ? g.berms : [];
    const caseOk = berms.length === expect.berms && parts.length === berms.length + 1
      && (!expect.wedgeExitBerm || (w && !w.atLimit && onBerm(g, w.exit) && onBerm(g, w.exit).nr === expect.wedgeExitBerm))
      && (!expect.atLimit || (w && w.atLimit))
      && (!expect.circleExitBerm || (onBerm(g, c.exit) && onBerm(g, c.exit).nr === expect.circleExitBerm))
      && (!expect.rowBetasDiffer || new Set(sl.infinite.rows.map((r) => r.beta)).size > 1);
    checks.push(check(caseOk, `${name}: Fall wie gedacht (${berms.length} Bermen${w ? `, Fuge θ = ${fixed(w.theta, 2)}° bis y = ${fixed(w.exit.y, 2)}` : ''}, Kreis ab ${fixed(c.exit.x, 2)} | ${fixed(c.exit.y, 2)})`));

    // Schritt 1: Eingaben der Bermen, je Teil h_i, n_i, L_i, dann L = Σ
    const geo = texOf(0);
    const bermText = berms.every((b) => secs[0].includes(`Berme ${b.nr}: z<sub>${b.nr}</sub> = `) && secs[0].includes(`Berme ${b.nr} liegt auf y = z<sub>${b.nr}</sub> = `));
    checks.push(check(bermText, `${name}: Bermen mit Höhe z und Breite b in den Eingaben und ihre Lage in den Koordinaten`));
    const partsOk = parts.every((p, j) => {
      const i = p.nr;
      const angle = j === 0 ? '\\beta' : `\\beta_{${j}}`;
      const nLine = geo.some((t) => t.includes(`n_{${i}} = \\dfrac{1}{\\tan ${angle}} = \\dfrac{1}{\\tan ${plainNum(p.beta)}^\\circ} = ${fixed(p.n, 2)}`));
      const hLine = geo.map((t) => t.match(new RegExp(`^h_\\{${i}\\} = .*? (?:=|\\\\approx) ([\\d.]+)\\\\,\\\\text\\{m\\}`))).find(Boolean);
      const LLine = geo.some((t) => t.startsWith(`L_{${i}} = h_{${i}} \\cdot n_{${i}} = `));
      return nLine && hLine && nearly(Number(hLine[1]), p.h, 0.005) && LLine;
    });
    checks.push(check(partsOk, `${name}: je Teil h_i, n_i = 1/tan β und L_i = h_i · n_i (${parts.length} Teile)`));
    const Lline = geo.map((t) => t.match(/^L = ((?:[Lb]_\{\d+\})(?: \+ [Lb]_\{\d+\})*) = ([\d. +]+?) (=|\\approx) \\underline\{\\underline\{([\d.]+)\\,\\text\{m\}\}\}/)).find(Boolean);
    let Lok = false;
    if (Lline) {
      const syms = Lline[1].split(' + ');
      const nums = Lline[2].split(' + ').map(Number);
      const sum = nums.reduce((s, v) => s + v, 0);
      const exact = parts.reduce((s, p) => s + p.h / Math.tan(p.beta * DEG), 0) + berms.reduce((s, b) => s + b.b, 0);
      Lok = syms.length === 2 * parts.length - 1 && nums.length === syms.length && nearly(sum, Number(Lline[4]), 0.005 * nums.length + 1e-9)
        && Lline[4] === fixed(g.L, 2) && nearly(exact, g.L, 1e-9) && (Lline[3] === '=') === (fixed(sum, 2) === Lline[4]);
    }
    checks.push(check(Lok, `${name}: L = Σ L_i + Σ b_k = ${Lline ? `${Lline[2]} ${Lline[3]} ${Lline[4]}` : '(fehlt)'} (L = ${fixed(g.L, 3)} m)`));

    // Schritt 3: unendliche Böschung je Zeile mit ihrem β
    const inf = texOf(2);
    const rowsOk = sl.infinite.rows.every((r) => inf.some((t) => t.includes(`\\dfrac{\\tan ${plainNum(r.phi)}^\\circ}{\\tan ${plainNum(r.beta)}^\\circ}`)));
    const ruleText = secs[2].includes('steilste Teil') || secs[2].includes('dieselbe Neigung');
    checks.push(check(rowsOk && ruleText && secs[2].includes('Warum der steilste Teil?'), `${name}: Überschlag je Schicht mit eigenem β (${sl.infinite.rows.map((r) => `${r.nr}: ${plainNum(r.beta)}°`).join(', ')}) und Regel dazu`));

    // Schritte 4/5: Starrkörper
    if (w && w.atLimit) {
      checks.push(check(secs[3].includes('fällt die Fuge mit dem untersten Böschungsteil zusammen') && secs[4].includes('für den untersten Teil'), `${name}: Rand θ → β mit dem untersten Teil erklärt`));
    } else if (w) {
      const berm = onBerm(g, w.exit);
      const wt = texOf(3);
      let lOk;
      if (berm) {
        const re = new RegExp(`^l = \\\\dfrac\\{y_e\\}\\{\\\\sin\\\\theta\\} = \\\\dfrac\\{${fixed(berm.y, 2).replace('.', '\\.')}\\}\\{\\\\sin ${fixed(w.theta, 2).replace('.', '\\.')}\\^\\\\circ\\} (=|\\\\approx) ${fixed(w.l, 2).replace('.', '\\.')}\\\\,`);
        lOk = wt.some((t) => re.test(t)) && secs[3].includes(`tritt auf der Berme ${berm.nr} aus`) && !secs[3].includes('auf der Krone aus') && !wt.some((t) => t.startsWith('l = \\dfrac{H}'));
      } else {
        lOk = wt.some((t) => t.startsWith('l = \\dfrac{H}{\\sin\\theta} = ')) && secs[3].includes('auf der Krone aus');
      }
      checks.push(check(lOk, `${name}: Gleitfuge ${berm ? `auf Berme ${berm.nr} mit l = y_e / sin θ` : 'auf der Krone mit l = H / sin θ'} (l = ${fixed(w.l, 2)} m)`));
      const Gline = wt.map((t) => t.match(/^G = \\sum G_i = ([\d. +]+?) (=|\\approx) ([\d.]+)\\,/)).find(Boolean);
      let Gok = false;
      if (Gline) {
        const nums = Gline[1].split(' + ').map(Number);
        Gok = nums.length >= 2 && nearly(nums.reduce((s, v) => s + v, 0), Number(Gline[3]), 0.005 * nums.length + 1e-9) && Gline[3] === fixed(w.G, 2) && secs[3].includes('springt an jeder Berme');
      }
      checks.push(check(Gok && secs[3].includes('<th class="num">y</th>'), `${name}: Keilgewicht G = Σ G_i aus Streifen zwischen Schichtgrenzen und Bermen (${Gline ? Gline[1] : 'fehlt'})`));
    }

    // Schritt 6: b_min aus dem niedrigsten Teil, Ein- und Austritt auf Bermen
    const hMin = Math.min(...parts.map((p) => p.h));
    const bm = texOf(5).map((t) => t.match(/^b_\{\\min\} = \\max\(1,\\ 0\.5 \\cdot h_\{\\min\}\) = \\max\(1,\\ 0\.5 \\cdot ([\d.]+)\) (=|\\approx) ([\d.]+)\\,/)).find(Boolean);
    checks.push(check(bm && nearly(Number(bm[1]), hMin, 0.005) && bm[3] === fixed(g.minWidth, 2) && secs[5].includes('niedrigsten Böschungsteils'), `${name}: b_min = max(1, 0.5 · h_min) mit h_min = ${fixed(hMin, 2)} m`));
    const exitBerm = onBerm(g, c.exit);
    const entryBerm = onBerm(g, c.entry);
    const where = (!exitBerm || secs[5].includes(`Austritt (links, auf der Berme ${exitBerm.nr})`)) && (!entryBerm || secs[5].includes(`Eintritt (rechts, auf der Berme ${entryBerm.nr})`));
    const scope = /Der Kreis tritt|Der Gleitkörper liegt zwischen|Ein- und Austritt liegen/.test(secs[5]);
    checks.push(check(where && scope, `${name}: Ein-/Austritt des Kreises${exitBerm ? ` (Austritt auf Berme ${exitBerm.nr})` : ''}${entryBerm ? ` (Eintritt auf Berme ${entryBerm.nr})` : ''} und welcher Teil rutscht`));
    checks.push(check(secs[0].includes('Wozu Bermen?'), `${name}: „Wozu Bermen?“ im Erklärmodus`));
  } catch (error) {
    checks.push(check(false, `${name}: Ausnahme ${error && error.stack ? error.stack : error}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// ---------- Bemessungswerte nach SIA 267 ----------

// eigene, frei gewählte Böschungen für den Weg mit Bemessungswerten
const SIA_CASES = [
  {
    name: 'SIA 267: zwei Schichten, GWS, Auflast mit Breite',
    model: () => bermModel({ H: 6, q: 15, gws: 3 }, [bermLayer(0, 3, 19, 29, 5), bermLayer(1, 8, 20, 27, 12)], { angle: 33, qDist: 1, qWidth: 4, water: 'level', method: 'sia267' }),
  },
  {
    name: 'SIA 267: c = 0, q = 0, F_d < 1',
    model: () => bermModel({ H: 5 }, [bermLayer(0, 10, 19, 30, 0)], { angle: 28, method: 'sia267' }),
  },
  {
    name: 'SIA 267: Berme, Hangwasser, Auflast unbegrenzt',
    model: () => bermModel({ H: 8, gws: 1, q: 10 }, [bermLayer(0, 2.5, 20, 32, 2), bermLayer(1, 10, 21, 30, 12)], { angle: 30, water: 'parallel', qDist: 2, method: 'sia267', berms: [{ z: 3, b: 2, angle: 35 }] }),
  },
];
const siaModel = (model) => sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), method: 'sia267' } });
const reNum = (text) => String(text).replace(/[.^$*+?()[\]{}|\\]/g, '\\$&');
// Abweichung einer gezeigten Zahl vom genauen Wert: höchstens eine halbe Einheit der letzten Stelle
const shownNear = (shown, value) => Math.abs(Number(shown) - value) <= 0.5 * 10 ** -digitsOf(shown) + 1e-9;

// Inhalt des Lösungswegs mit Bemessungswerten (deutsch und englisch, Erklärt und Prüfung)
function designChecks(name, model, sl) {
  const checks = [];
  const keep = lang();
  try {
    setLanguage('de', { store: false });
    const D = sl.design;
    const html = slopeSolution(model, sl, { mode: 'explain', decimals: 2 }).html;
    const exam = slopeSolution(model, sl, { mode: 'exam', decimals: 2 }).html;
    const secs = sectionsOf(html);
    const at = secs.findIndex((s) => s.includes('Bemessungswerte nach SIA 267</h3>') || /<h3><span class="sol-num">\d+<\/span>Bemessungswerte nach SIA 267/.test(s));
    checks.push(check(at === 2 && secs.length === 10 && sectionsOf(exam).length === 10, `${name}: Schritt „Bemessungswerte nach SIA 267“ als dritter Schritt (nach Boden und Wasser), ${secs.length} Schritte`));
    const sec = secs[at] || '';
    const dt = texLines(sec).map((l) => l.tex);
    checks.push(check(dt.includes('\\gamma_\\varphi = 1.2,\\qquad \\gamma_c = 1.5') && dt.includes('\\tan\\varphi_d = \\dfrac{\\tan\\varphi}{\\gamma_\\varphi},\\qquad c_d = \\dfrac{c}{\\gamma_c}'),
      `${name}: γ_φ = 1.2, γ_c = 1.5 und die Regeln tan φ_d = tan φ / γ_φ, c_d = c / γ_c`));
    checks.push(check(dt.includes('\\gamma_Q = 1.3') && sec.includes('SIA 260'), `${name}: γ_Q = 1.3 als eigene Zeile (SIA 260, Typ 2)`));
    // je Schicht φ_d und c_d mit eingesetzten Zahlen, gezeigter Wert passt zum genauen
    const multi = D.layers.length > 1;
    let layersOk = D.layers.length === sl.geometry.layers.length;
    for (const l of D.layers) {
      const idx = multi ? `,${l.nr}` : '';
      const pr = new RegExp(`^\\\\varphi_\\{d${reNum(idx)}\\} = \\\\arctan\\\\dfrac\\{\\\\tan ${reNum(plainNum(l.phiK))}\\^\\\\circ\\}\\{1\\.2\\} (=|\\\\approx) \\\\underline\\{\\\\underline\\{([\\d.]+)\\^\\\\circ\\}\\}$`);
      const cr = new RegExp(`^c_\\{d${reNum(idx)}\\} = \\\\dfrac\\{${reNum(plainNum(l.cK))}\\}\\{1\\.5\\} (=|\\\\approx) \\\\underline\\{\\\\underline\\{([\\d.]+)\\\\,`);
      const pm = dt.map((t) => t.match(pr)).find(Boolean);
      const cm = dt.map((t) => t.match(cr)).find(Boolean);
      // „=“, wenn die Rechnung mit den gezeigten Eingaben gerundet den gezeigten Wert ergibt (wie überall im Lösungsweg)
      const okP = pm && shownNear(pm[2], l.phiD) && nearly(l.phiD, Math.atan(Math.tan(l.phiK * DEG) / 1.2) / DEG, 1e-12) && (pm[1] === '=') === (fixed(l.phiD, digitsOf(pm[2])) === pm[2]);
      const okC = cm && shownNear(cm[2], l.cD) && nearly(l.cD, l.cK / 1.5, 1e-12) && (cm[1] === '=') === (fixed(l.cD, digitsOf(cm[2])) === cm[2]);
      if (!okP || !okC) layersOk = false;
    }
    checks.push(check(layersOk, `${name}: je Schicht φ_d = arctan(tan φ / 1.2) und c_d = c / 1.5 mit Zahlen, gerundet wie gezeigt (= bzw. ≈)`));
    if (D.qK > 0) {
      const qr = new RegExp(`^q_d = \\\\gamma_Q \\\\cdot q = 1\\.3 \\\\cdot ${reNum(plainNum(D.qK))} (=|\\\\approx) \\\\underline\\{\\\\underline\\{([\\d.]+)\\\\,`);
      const qm = dt.map((t) => t.match(qr)).find(Boolean);
      checks.push(check(qm && shownNear(qm[2], D.qD) && nearly(D.qD, 1.3 * D.qK, 1e-12) && nearly(sl.geometry.load.q, D.qD, 1e-12),
        `${name}: q_d = γ_Q · q = 1.3 · ${plainNum(D.qK)} = ${qm ? qm[2] : '?'} kN/m², die Rechnung nimmt q_d`));
    } else {
      checks.push(check(sec.includes('Keine Auflast: q<sub>d</sub> = 0.'), `${name}: ohne Auflast „q_d = 0“`));
    }
    // danach überall φ_d, c_d, q_d und der Index d; kein φ ohne d und kein F ohne d in den Formeln
    const rest = secs.filter((_, i) => i !== at).join('');
    const rt = texLines(rest).map((l) => l.tex);
    const plainPhi = rt.find((t) => /\\varphi(?!_d|_\{d)/.test(t));
    const plainF = rt.find((t) => /F_\{\\infty\}|F_\{\\text\{(Kreis|Keil|tr)\}\}|F_\{\\min\}|F_\{\\text\{erf\}\}/.test(t));
    checks.push(check(!plainPhi && !plainF, `${name}: nach dem Schritt nur φ_d und F mit Index d${plainPhi ? ` – „${plainPhi}“` : ''}${plainF ? ` – „${plainF}“` : ''}`));
    checks.push(check(rt.some((t) => t.startsWith('F_{\\text{tr},d} = \\dfrac{\\tan\\varphi_d}{\\tan\\beta}')) && rt.some((t) => t.startsWith('F_{\\infty,d} = ')),
      `${name}: Überschlag F_tr,d = tan φ_d / tan β, F_∞,d`));
    checks.push(check(rt.some((t) => t.startsWith('F_{\\text{Keil},d}')) && rt.some((t) => /c_\{d,i\} \\cdot b_i \+ .* \\cdot \\tan\\varphi_\{d,i\}/.test(t))
      && rest.includes('<th class="num">φ<sub>d</sub></th>') && rest.includes('<th class="num">c<sub>d</sub></th>'),
    `${name}: Starrkörper F_Keil,d, Lamellen mit c_d,i und tan φ_d,i (Tabelle φ_d, c_d)`));
    const phiCells = sl.circle.slices.every((s) => rest.includes(`<td class="num">${fixed(s.phi, 2).replace(/\.?0+$/, '')}</td>`) || rest.includes(`<td class="num">${fixed(s.phi, 2)}</td>`));
    checks.push(check(phiCells, `${name}: Lamellentabelle mit φ_d (z. B. ${fixed(sl.circle.slices[0].phi, 2)}°)`));
    if (D.qK > 0 && sl.wedge && sl.wedge.P > 0) {
      const pLine = rt.find((t) => t.startsWith('P = q_d \\cdot b_{\\text{P}} = '));
      const pNum = pLine && pLine.match(/= (-?[\d.]+) \\cdot ([\d.]+) (?:=|\\approx)/);
      checks.push(check(pNum && shownNear(pNum[1], D.qD) && !rt.some((t) => t.startsWith('P = q \\cdot')), `${name}: Keil mit P = q_d · b_P (q_d = ${pNum ? pNum[1] : '?'})`));
    }
    // Eingaben: q wie eingegeben, F_erf zählt nicht
    checks.push(check(secs[0].includes('Nachweis mit Bemessungswerten nach SIA 267: F<sub>d</sub> ≥ 1.00') && !secs[0].includes('Erforderliche Sicherheit'),
      `${name}: Eingaben mit „F_d ≥ 1.00“ statt F_erf`));
    // Nachweis F_d ≥ 1.00
    const last = secs[secs.length - 1] || '';
    const lt = texLines(last).map((l) => l.tex);
    const ok = sl.verdict.ok;
    const proof = lt.find((t) => t.startsWith('F_{d} = F_{\\text{Kreis},d} = '));
    checks.push(check(proof && proof.includes(ok ? '\\ge' : '<') && proof.includes('1.00') && !proof.includes('erf') && verdictOf(last) === (ok ? 'ok' : 'bad')
      && last.includes(ok ? 'Nachweis mit Bemessungswerten nach SIA 267 ist erfüllt' : 'F<sub>d</sub> &lt; 1.00') && !last.includes('rechnerisch nicht standsicher'),
    `${name}: Nachweis F_d = F_Kreis,d ${ok ? '≥' : '<'} 1.00 (${ok ? '✓' : '✗'})`));
    checks.push(check(lt.some((t) => /^F_\{\\infty,d\} = [\d.]+,\\qquad F_\{\\text\{Keil\},d\} = [\d.]+,\\qquad F_\{\\text\{Kreis\},d\} = [\d.]+$/.test(t)),
      `${name}: Vergleich F_∞,d, F_Keil,d, F_Kreis,d`));
    checks.push(check(html.includes('Warum genügt F<sub>d</sub> ≥ 1.0?') && !exam.includes('Warum genügt'), `${name}: „Warum genügt F_d ≥ 1.0?“ nur im Erklärmodus`));
    setLanguage('en', { store: false });
    const en = slopeSolution(model, sl, { mode: 'explain', decimals: 2 }).html;
    checks.push(check(en.includes('Design values to SIA 267') && en.includes('Check with design values to SIA 267: F<sub>d</sub> ≥ 1.00') && en.includes('Why is F<sub>d</sub> ≥ 1.0 enough?'),
      `${name}: englisch „Design values to SIA 267“, F_d ≥ 1.00`));
  } catch (error) {
    checks.push(check(false, `${name}: Ausnahme ${error && error.stack ? error.stack : error}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Kap. 9 (Standard) Zeichen für Zeichen gleich: method fehlt (ältere Stände) oder 'char'; ein SL ohne bzw. mit
// leerem design gibt denselben Lösungsweg. Geprüft werden Rechnung, Lösungsweg, Karte, Kopfzeile, Skizze und die
// Felder von „Eigene Lösung prüfen“ (die SL von Hand haben kein ganzes Modell: dort nur Lösungsweg und Karte).
const CHAR_STAGES = [['overview', 2], ['exam', 0], ['exam', 1], ['exam', 2], ['exam', 3], ['exam', 4], ['explain', 2]];
function sameOutputs(model, slA, slB, modelB = model, full = true) {
  const diff = [];
  const keep = lang();
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      for (const [mode, decimals] of CHAR_STAGES) {
        if (slopeSolution(model, slA, { mode, decimals }).html !== slopeSolution(modelB, slB, { mode, decimals }).html) diff.push(`Lösungsweg ${lng} ${mode} ${decimals}`);
      }
      for (const decimals of [0, 2, 4]) if (slopeHtml(slA, { decimals }) !== slopeHtml(slB, { decimals })) diff.push(`Karte ${lng} ${decimals}`);
      if (!full) continue;
      const all = { slope: true };
      if (JSON.stringify(statusOf(model, { slope: slA }, all)) !== JSON.stringify(statusOf(modelB, { slope: slB }, all))) diff.push(`Kopfzeile ${lng}`);
      if (JSON.stringify(selfCheckTargets(model, null, { slope: slA })) !== JSON.stringify(selfCheckTargets(modelB, null, { slope: slB }))) diff.push(`Eigene Lösung ${lng}`);
      const fig = (m, s) => JSON.stringify(drawSlopeFigure(m, s, { width: 700, decimals: 2, colorOf: () => 1, style: 'hatch' }));
      if (fig(model, slA) !== fig(modelB, slB)) diff.push(`Skizze ${lng}`);
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return diff;
}

function charSameChecks(core, examples) {
  const checks = [];
  for (const ex of examples) {
    const withChar = sanitizeModel(clone(ex.model));
    const without = clone(withChar);
    delete without.slope.method;
    const slChar = core.computeSlope(withChar);
    const slNone = core.computeSlope(without);
    const sameCore = JSON.stringify(slChar) === JSON.stringify(slNone) && !('design' in slChar) && withChar.slope.method === 'char'
      && slChar.geometry.layers.every((l) => !('phiK' in l) && !('cK' in l)) && (!slChar.geometry.load || !('qK' in slChar.geometry.load));
    checks.push(check(sameCore, `${ex.id}: Rechnung mit method = 'char' gleich wie ohne Feld, ohne design, phiK, cK, qK`));
    const diff = sameOutputs(withChar, slChar, slNone, without);
    checks.push(check(!diff.length, `${ex.id}: 'char' und ohne Feld – Lösungsweg, Karte, Kopfzeile, Skizze, Eigene Lösung gleich (DE/EN, alle Stufen)${diff.length ? ` – anders: ${diff.join(', ')}` : ''}`));
  }
  // SL von Hand: design fehlt, ist null oder ein anderer Weg → derselbe Lösungsweg
  for (const h of HAND) {
    const diff = [
      ...sameOutputs(h.model, h.sl, { ...h.sl, design: null }, h.model, false),
      ...sameOutputs(h.model, h.sl, { ...h.sl, design: undefined }, h.model, false),
      ...sameOutputs(h.model, h.sl, { ...h.sl, design: { method: 'char' } }, h.model, false),
    ];
    checks.push(check(!diff.length, `${h.name}: design null/undefined/anderer Weg ändert Lösungsweg und Karte nicht${diff.length ? ` – anders: ${diff.join(', ')}` : ''}`));
    checks.push(check(!slopeSolution(h.model, h.sl, { mode: 'explain', decimals: 2 }).html.includes('SIA 267'), `${h.name}: Kap. 9 ohne „SIA 267“`));
  }
  return checks;
}

export async function testGroups() {
  const groups = [];
  for (const h of HAND) groups.push({ title: `Lösungsweg Böschung – ${h.name}`, checks: caseChecks(h.name, h.model, h.sl) });
  groups.push({ title: 'Lösungsweg Böschung – Randfälle und Inhalt', checks: contentChecks().concat(selfChecks(), noBermChecks()) });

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
  const withBerms = examples.filter((ex) => ex.model.slope && Array.isArray(ex.model.slope.berms) && ex.model.slope.berms.length > 0);
  const checks = [check(examples.length >= 3 && withBerms.length >= 1, `${examples.length} Böschungsbeispiele in examples.js, davon ${withBerms.length} mit Bermen`)];
  for (const ex of examples) {
    const model = sanitizeModel(clone(ex.model));
    const sl = core.computeSlope(model);
    if (!sl || !sl.ok || !sl.circle) {
      checks.push(check(false, `${ex.id}: computeSlope ohne Kreis (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    checks.push(...caseChecks(ex.id, model, sl));
    const n = sl.geometry && Array.isArray(sl.geometry.berms) ? sl.geometry.berms.length : 0;
    if (n > 0) checks.push(...bermChecks(ex.id, model, sl, { berms: n }));
  }
  groups.push({ title: 'Lösungsweg Böschung – Beispiele mit computeSlope', checks });

  // eigene Böschungen mit Bermen
  const bermGroup = [];
  for (const bc of BERM_CASES) {
    const model = bc.model();
    const sl = core.computeSlope(model);
    if (!sl || !sl.ok || !sl.circle) {
      bermGroup.push(check(false, `${bc.name}: computeSlope ohne Kreis (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    bermGroup.push(...caseChecks(bc.name, model, sl), ...bermChecks(bc.name, model, sl, bc.expect));
  }
  groups.push({ title: 'Lösungsweg Böschung – Bermen mit computeSlope', checks: bermGroup });

  // Bemessungswerte nach SIA 267: die Beispiele umgeschaltet und eigene Fälle
  const siaGroup = [];
  const siaRuns = examples.map((ex) => ({ name: `${ex.id} (SIA 267)`, model: siaModel(ex.model) })).concat(SIA_CASES.map((c) => ({ name: c.name, model: c.model() })));
  let below = 0;
  for (const run of siaRuns) {
    const sl = core.computeSlope(run.model);
    if (!sl || !sl.ok || !sl.circle || !sl.design) {
      siaGroup.push(check(false, `${run.name}: computeSlope ohne Kreis oder ohne sl.design (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    if (!sl.verdict.ok) below += 1;
    siaGroup.push(...caseChecks(run.name, run.model, sl), ...designChecks(run.name, run.model, sl));
  }
  siaGroup.push(check(below > 0 && below < siaRuns.length, `SIA 267: Fälle mit F_d ≥ 1 und mit F_d < 1 (${below} von ${siaRuns.length} nicht erfüllt)`));
  groups.push({ title: 'Lösungsweg Böschung – Bemessungswerte nach SIA 267', checks: siaGroup });
  groups.push({ title: 'Lösungsweg Böschung – Kap. 9 unverändert (ohne Umschalter)', checks: charSameChecks(core, examples) });
  return groups;
}
