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
// Eigener Gleitkreis (slope.ownCircle): Schritt „Eigener Gleitkreis (Kontrolle)“ vor dem Nachweis mit frei gewählten
// Kreisen (F_eigen >, ≈ und < F_min, Kap. 9 und SIA 267, ungültige Kreise); die übrigen Schritte bleiben Zeichen für
// Zeichen gleich, und ohne eigenen Kreis (null oder ohne Feld) ändert sich nichts.
// Freie Gleitfläche nach Spencer (slope.freeSurface): Abschnitt „Freie Gleitfläche nach Spencer“ mit drei Schritten vor
// dem Nachweis (Fläche mit Regeln und Knoten, Lamellen nach Spencer, Kräfte- und Momentengleichgewicht), Zahlen wie
// sl.free (Lamellen bei F und θ der Lösung, Iteration θ | F_f | F_m nur in Prüfung und Erklärt, Restsummen,
// Zwischenkräfte Z, E, X), Vergleich mit dem Kreis, Hinweis bei φ = 0 (slFreeCohesive), Nachweis nennt die massgebende
// Methode; ohne zulässige Fläche ein Hinweisschritt (von Hand und gerechnet); Umschalter aus (false oder ohne Feld)
// ändert nichts.
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone, emptyModel } from './model.js';
import { slopeSolution, SLOPE_PARTS } from './solution-slope.js';
import { FREE_SURFACE, computeSlope as solveSlope } from './slope.js';
import { partTitle, PART_KEYS } from './solution-parts.js';
import { verdictOf } from './solution-ui.js';
import { verdictTexts } from './verdict.js';
import { unhold, plainNum } from './solution-base.js';
import { fixed } from '../shared/format.js';
import { message } from './messages.js';
import { slopeHtml, statusOf, ownCirclePrefill } from './app.js';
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
// n = 1/tan β mit mindestens drei gültigen Ziffern: 1.19, 0.839, 0.0875
const nPlaces = (n) => Math.max(2, 2 - Math.floor(Math.log10(n)));

// Wert F im Nachweis: „F_{\min} = F_{\text{…}} = \underline{\underline{X}}“, mit Bemessungswerten (SIA 267)
// „F_{d} = F_{\text{…},d} = …“
function proofValue(html) {
  for (const { tex } of texLines(html)) {
    // auch F_{\infty}: F∞ einer Schicht ohne Kohäsion kann massgebend sein (Entscheid vom 21.12.2026, Frage 9)
    const m = tex.match(/^F_\{(?:\\min|d)\} = F_\{(?:\\text\{[^}]*\}|\\infty)(?:,d)?\} = \\underline\{\\underline\{(-?[\d.]+)\}\}/);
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
    row.z = use === 'm' ? l.yTop - l.yBottom : Math.min(H, l.yTop) - Math.max(0, l.yBottom === null ? 0 : l.yBottom);
    row.dFc = l.c / (l.gamma * row.z * Math.sin(beta * DEG) * Math.cos(beta * DEG));
    row.Fc = row.F + row.dFc;
    rows.push(row);
    if (!governing || row.Fc < governing.F) governing = { id: row.id, nr: row.nr, case: use, F: row.Fc };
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
          // mit dem Umschalter (sl.free vorhanden, auch null) steht der Abschnitt slopeFree vor dem Nachweis
          const wantParts = sl.free !== undefined ? [...SLOPE_PARTS.slice(0, -1), 'slopeFree', SLOPE_PARTS[SLOPE_PARTS.length - 1]] : SLOPE_PARTS;
          checks.push(check(JSON.stringify(parts) === JSON.stringify(wantParts), `${tag}: Abschnitte ${parts.join(', ')}`));
          const rows = (html.match(/<tr data-slice="\d+">/g) || []).length;
          const inDetails = /<details class="sol-details gb-sol-slices-box">[\s\S]*?<tr data-slice=/.test(html);
          checks.push(check(rows === nSlices && inDetails === (mode === 'overview'), `${tag}: ${rows} Lamellenzeilen = ${nSlices}, ${mode === 'overview' ? 'zugeklappt' : 'offen'}`));
          const last = secs[secs.length - 1] || '';
          const rest = html.slice(0, html.lastIndexOf(last));
          checks.push(check(verdictOf(last) === (ok ? 'ok' : 'bad') && verdictOf(rest) === '', `${tag}: Urteil ${ok ? '✓' : '✗'} nur im Nachweis (${verdictOf(last) || 'keins'})`));
          const shown = proofValue(last);
          const want = verdictTexts(sl.verdict.F, sl.verdict.Freq, ok, d, 'ge', 'exact').value;
          checks.push(check(shown !== null && shown === want && digitsOf(shown) >= d && shown === fixed(sl.F, digitsOf(shown)), `${tag}: F im Nachweis ${shown} = sl.F gerundet (${want})`));
          // Σ resist / Σ drive des Kreises: passt zu F_Kreis; ist der Kreis massgebend (immer ohne Umschalter), steht dort
          // dieselbe Zahl wie im Nachweis, sonst mindestens so viele Stellen wie üblich
          const Fc = sl.circle.F;
          const circleGoverns = sl.governs !== 'free' && sl.governs !== 'infinite'; // 'infinite': Frage 9 (21.12.2026)
          const ratio = sumRatio(html);
          let ratioOk = false;
          if (ratio) {
            const a = Number(ratio.a);
            const b = Number(ratio.b);
            const tolA = 0.5 * 10 ** -digitsOf(ratio.a);
            const tolB = 0.5 * 10 ** -digitsOf(ratio.b);
            const tol = tolA / Math.abs(b) + (Math.abs(a) * tolB) / (b * b) + 1e-5 * Math.max(1, Fc) + 1e-9;
            ratioOk = Math.abs(a / b - Fc) <= tol && (circleGoverns ? ratio.value === shown : ratio.value === fixed(Fc, digitsOf(ratio.value)) && digitsOf(ratio.value) >= d)
              && (ratio.rel === '=') === (fixed(a / b, digitsOf(ratio.value)) === ratio.value);
          }
          checks.push(check(ratioOk, `${tag}: Σ resist / Σ drive = ${ratio ? `${ratio.a}/${ratio.b} ${ratio.rel} ${ratio.value}` : '(fehlt)'} passt zu F_Kreis = ${fixed(Fc, 4)}`));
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
    checks.push(check(/R_\{\\text\{(?:Keil|wedge)\}\} = \\sum R_i = /.test(texLines(two).map((l) => l.tex).join('\n')), 'Zwei Schichten: R_Keil = Σ R_i aus der Tabelle der Abschnitte'));
    checks.push(check(/G = \\sum G_i = /.test(texLines(two).map((l) => l.tex).join('\n')) && two.includes('gb-sol-wedge-bands'), 'Zwei Schichten: G = Σ G_i aus den Trapezen des Keils'));
    checks.push(check(texLines(limit).some((l) => l.tex.includes('\\lim_{\\theta \\to \\beta}')) && limit.includes('Rand θ → β'), 'Rand θ → β: Grenzwert statt Nullen'));
    checks.push(check(texLines(limit).some((l) => /^F_\{h\}/.test(l.tex) || /^F_\{h,1\}/.test(l.tex)) && texLines(limit).some((l) => /^m = /.test(l.tex)), 'Hangwasser: Fall m mit m = (h₁ − d)/h₁'));
    checks.push(check(limit.includes('Ohne Kohäsion nähern sich flache Kreise'), 'c = 0: Hinweis zu flachen Kreisen (slShallowC0)'));
    checks.push(check(texLines(soft).some((l) => /^P = q \\cdot b_\{\\text\{P\}\}/.test(l.tex)) && soft.includes('nach rechts unbegrenzt'), 'Auflast unbegrenzt: P = q · b_P auf dem Keil'));
    checks.push(check(!texLines(limit).some((l) => /^[GNT] = .*\d/.test(l.tex)), 'Rand θ → β: keine Zeilen G, N, T mit Zahlen (nur Nullen)'));
    checks.push(check(texLines(limit).some((l) => /W_i \+ P_i - U_i/.test(l.tex)), 'Hangwasser und Auflast: Z_i mit W_i + P_i − U_i'));
    checks.push(check(texLines(soft).some((l) => /^y_w = H - z_\{\\text\{GWS\}\}/.test(l.tex)) && soft.includes('tritt an der Böschung aus'), 'GWS über dem Fuss: y_w und Hinweis (slWaterAboveToe)'));
    checks.push(check(soft.includes('F &lt; 1') || soft.includes('F < 1'), 'F < 1: Hinweis „rechnerisch nicht standsicher“ (slFBelowOne)'));
    checks.push(check(soft.includes('Mit Kohäsion ist F∞ nur ein Überschlag und zählt nicht zum Urteil') && texLines(soft).some((l) => /^F_\{?c.*= .*\\dfrac\{\d.*\\cdot \\sin \d/.test(l.tex)), 'c > 0: F∞ mit Kohäsion als Formel und Zahl, zählt nicht (slInfiniteNoCohesion)'));
    // schmaler Kreis in einer dünnen Schicht (N1/N3, 21.12.2026): Mindestbreite, Lage, Abhilfe und F∞ mit c, deutsch und englisch
    for (const lng of ['de', 'en']) {
      const m = softTop('char', 0.2);
      const s = solveSlope(m);
      setLanguage(lng, { store: false });
      const html = slopeSolution(m, s, { mode: 'explain', decimals: 2, start: 1, lang: lng }).html;
      setLanguage('de', { store: false });
      const row = s.infinite.rows[0];
      const line = texLines(html).find((l) => l.tex.startsWith('F_{c,1} = '));
      const want = lng === 'de'
        ? ['Der ungünstigste Kreis bleibt ganz in Schicht 1.', '0.35 m', 'Abhilfe: Böschung flacher, Schicht 1 abdecken, verbessern oder sichern.', 'lässt den Halt an den Enden der Schicht weg']
        : ['The least favourable circle stays entirely in layer 1.', '0.35 m', 'Remedies: flatter slope, cover, improve or secure layer 1.', 'leaves out the support at the ends of the layer'];
      const lack = want.filter((t) => !html.includes(t));
      checks.push(check(s.circle.search.thin && !lack.length && line && line.tex.includes(fixed(row.Fc, 2)) && line.tex.includes('0.70') && !/NaN|undefined/.test(html),
        `Schmaler Kreis (${lng}): Schicht, Mindestbreite, Abhilfe, F_c,1 = ${fixed(row.Fc, 2)}${lack.length ? ` – fehlt: ${lack.join(' | ')}` : ''}`));
    }
    // Prüfung der Oberfläche 07.12.2026: Verständlichkeit
    checks.push(check(soft.includes('Was bringt die Kohäsion?') && !limit.includes('Was bringt die Kohäsion?'), 'c > 0: „Was bringt die Kohäsion?“ im Erklärmodus, bei c = 0 nicht'));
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
    const titles = { slopeGeo: ['Böschung und Boden', 'Slope and soil'], slopeInf: ['Unendlich lange Böschung', 'Infinite slope'], slopeWedge: ['Ebene Gleitfuge', 'Planar slip surface'], slopeCircle: ['Gleitkreis nach Bishop', 'Slip circle (Bishop)'], slopeProof: ['Nachweis', 'Check'] };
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
      const nLine = geo.some((t) => t.includes(`n_{${i}} = \\dfrac{1}{\\tan ${angle}} = \\dfrac{1}{\\tan ${plainNum(p.beta)}^\\circ} = ${fixed(p.n, nPlaces(p.n))}`));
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
    // jeder Teil jeder Schicht mit seinem β, seinem Höhenbereich und dem F des Falls, der dort zählt (Entscheid vom 26.12.2026)
    const partText = secs[2].replace(/<sub>/g, '_').replace(/<[^>]+>/g, '');
    const rowsOk = sl.infinite.rows.every((r) => Array.isArray(r.parts) && r.parts.every((p) => {
      const F = { dry: p.Fdry, wet: p.Fwet, m: p.Fm }[p.case];
      return inf.some((t) => t.includes(`\\dfrac{\\tan ${plainNum(r.phi)}^\\circ}{\\tan ${plainNum(p.beta)}^\\circ}`) && t.endsWith(` ${fixed(F, 2)}`))
        && partText.includes(`${fixed(p.y0, 2)} bis ${fixed(p.y1, 2)}`) && (!(r.c > 0) || inf.some((t) => t.includes(`\\cdot ${fixed(p.z, 2)} \\cdot \\sin ${plainNum(p.beta)}^\\circ`) && t.endsWith(` ${fixed(p.Fc, 2)}`)));
    }));
    const ruleText = partText.includes('jeder Teil der Böschung ein eigener Hang') || partText.includes('dieselbe Neigung');
    const gp = sl.infinite.governing.parts;
    const govText = !gp || partText.includes(`${gp.length > 1 ? 'Teile' : 'Teil'} ${gp.join(' und ')}`);
    checks.push(check(rowsOk && ruleText && govText && secs[2].includes('Warum jeder Teil für sich?') && !partText.includes('steilste Teil'), `${name}: Überschlag je Schicht und Teil (${sl.infinite.rows.map((r) => `${r.nr}: ${(r.parts || []).map((p) => `${plainNum(p.beta)}° ${p.case}`).join(', ')}`).join('; ')}) und Regel dazu`));

    // Schritte 4/5: Starrkörper
    if (w && w.atLimit) {
      checks.push(check(secs[3].includes('fällt die Fuge mit dem untersten Böschungsteil zusammen') && secs[4].includes('ist die Neigung des untersten Teils'), `${name}: Rand θ → β mit dem untersten Teil erklärt`));
    } else if (w) {
      const berm = onBerm(g, w.exit);
      const wt = texOf(3);
      let lOk;
      if (berm) {
        const re = new RegExp(`^l = \\\\dfrac\\{y_e\\}\\{\\\\sin\\\\theta\\} = \\\\dfrac\\{${fixed(berm.y, 2).replace('.', '\\.')}\\}\\{\\\\sin ${fixed(w.theta, 2).replace('.', '\\.')}\\^\\\\circ\\} (=|\\\\approx) ${fixed(w.l, 2).replace('.', '\\.')}\\\\,`);
        lOk = wt.some((t) => re.test(t)) && secs[3].includes(`endet oben auf der Berme ${berm.nr}`) && !secs[3].includes('die Fuge endet oben auf der Krone') && !wt.some((t) => t.startsWith('l = \\dfrac{H}'));
      } else {
        lOk = wt.some((t) => t.startsWith('l = \\dfrac{H}{\\sin\\theta} = ')) && secs[3].includes('die Fuge endet oben auf der Krone');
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
    // mit dem Umschalter (freie Gleitfläche nach Spencer): drei Schritte mehr (ohne zulässige Fläche einer)
    const nSteps = 10 + (sl.free === undefined ? 0 : sl.free ? 3 : 1);
    checks.push(check(at === 2 && secs.length === nSteps && sectionsOf(exam).length === nSteps, `${name}: Schritt „Bemessungswerte nach SIA 267“ als dritter Schritt (nach Boden und Wasser), ${secs.length} Schritte`));
    const sec = secs[at] || '';
    const dt = texLines(sec).map((l) => l.tex);
    checks.push(check(dt.includes('\\gamma_\\varphi = 1.2,\\qquad \\gamma_c = 1.5') && dt.includes('\\tan\\varphi_d = \\dfrac{\\tan\\varphi}{\\gamma_\\varphi},\\qquad c_d = \\dfrac{c}{\\gamma_c}'),
      `${name}: γ_φ = 1.2, γ_c = 1.5 und die Regeln tan φ_d = tan φ / γ_φ, c_d = c / γ_c`));
    checks.push(check(dt.includes('\\gamma_Q = 1.3') && sec.includes('SIA 260, Grenzzustand Typ 3'), `${name}: γ_Q = 1.3 als eigene Zeile (SIA 260, Grenzzustand Typ 3)`));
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
    const plainPhi = rt.find((t) => /\\varphi(?!_d|_\{d|,d)/.test(t));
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
    checks.push(check(secs[0].includes('Nachweis mit Bemessungswerten nach SIA 267: F<sub>d</sub> ≥ 1.00') && !secs[0].includes('Erforderliche Sicherheit F'),
      `${name}: Eingaben mit „F_d ≥ 1.00“ statt F_erf`));
    // Nachweis F_d ≥ 1.00
    const last = secs[secs.length - 1] || '';
    const lt = texLines(last).map((l) => l.tex);
    const ok = sl.verdict.ok;
    // massgebend: der Kreis bzw. mit dem Umschalter die freie Fläche nach Spencer, wenn sie das kleinere F hat; seit dem
    // Entscheid vom 21.12.2026 (Frage 9) F∞,d einer Schicht ohne Kohäsion, wenn er noch kleiner ist (hier c = 0: vorher Kreis)
    const gov = sl.governs === 'free' ? 'Spencer' : sl.governs === 'infinite' ? '∞' : 'Kreis';
    const govTex = sl.governs === 'infinite' ? '\\infty' : `\\text{${gov}}`;
    const proof = lt.find((t) => t.startsWith(`F_{d} = F_{${govTex},d} = `));
    checks.push(check(proof && proof.includes(ok ? '\\ge' : '<') && proof.includes('1.00') && !proof.includes('erf') && verdictOf(last) === (ok ? 'ok' : 'bad')
      && last.includes(ok ? 'Nachweis mit Bemessungswerten nach SIA 267 ist erfüllt' : 'F<sub>d</sub> &lt; 1.00') && !last.includes('rechnerisch nicht standsicher'),
    `${name}: Nachweis F_d = F_${gov},d ${ok ? '≥' : '<'} 1.00 (${ok ? '✓' : '✗'})`));
    const withFree = sl.free ? ',\\\\qquad F_\\{\\\\text\\{Spencer\\},d\\} = [\\d.]+' : '';
    const cmpRe = new RegExp(`^F_\\{\\\\infty,d\\} = [\\d.]+,\\\\qquad F_\\{\\\\text\\{Keil\\},d\\} = [\\d.]+,\\\\qquad F_\\{\\\\text\\{Kreis\\},d\\} = [\\d.]+${withFree}$`);
    checks.push(check(lt.some((t) => cmpRe.test(t)), `${name}: Vergleich F_∞,d, F_Keil,d, F_Kreis,d${sl.free ? ', F_Spencer,d' : ''}`));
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

// Hangwasser mit Flurabstand, eine Schicht: F_w mit Begründung; d = 0 bei mehreren Schichten: m = 1 (Prüfrunde 26-12, A34R)
function seepageTextChecks(core) {
  const checks = [];
  const keep = lang();
  setLanguage('de', { store: false });
  try {
    const base = exampleModel('boeschung-hangwasser');
    const one = sanitizeModel({ ...clone(base), gws: 2, layers: [{ ...clone(base.layers[0]), c: 0 }] });
    const s1 = core.computeSlope(one);
    const h1 = slopeSolution(one, s1, { mode: 'explain', decimals: 2 }).html;
    checks.push(check(s1.infinite && s1.infinite.governing.case === 'wet' && /aber nur eine Schicht in der Böschungsfläche: Es zählt F(?:_w|<sub>w<\/sub>)/.test(h1) && !/Das Wasser erreicht die Böschung: massgebend/.test(h1), 'Hangwasser mit Flurabstand, eine Schicht: Satz, warum F_w zählt'));
    // „Warum zählt die unendlich lange Böschung?“ nennt die Formel, die zählt (Lesertest 26.12.2026)
    {
      const reason = (m, lang) => { setLanguage(lang, { store: false }); const html = slopeSolution(m, core.computeSlope(m), { mode: 'explain', decimals: 2 }).html.replace(/<[^>]+>/g, ''); setLanguage('de', { store: false }); return html; };
      const dry = sanitizeModel({ ...clone(one), gws: null });
      const wetText = 'Hier ist F∞ = (γ − γw)/γ · tan φ / tan β: gerechnet mit Wasser bis OK Gelände';
      checks.push(check(s1.governs === 'infinite' && reason(one, 'de').includes(wetText) && reason(one, 'en').includes('Here F∞ = (γ − γw)/γ · tan φ / tan β: calculated with water up to ground level') && !reason(one, 'de').includes('Sie ist F∞ = tan φ / tan β'), 'Hangwasser: Die Begründung nennt F∞ mit dem Wasser, nicht tan φ / tan β'));
      checks.push(check(core.computeSlope(dry).infinite.governing.case === 'dry' && reason(dry, 'de').includes('Sie ist F∞ = tan φ / tan β.') && !reason(dry, 'de').includes(wetText), 'Trocken: F∞ = tan φ / tan β'));
    }
    const two = sanitizeModel({ ...clone(base), gws: 0 });
    const h2 = slopeSolution(two, core.computeSlope(two), { mode: 'explain', decimals: 2 }).html;
    checks.push(check(/Bei Hangwasser bis OK Gelände \(d = 0\) ist m = 1/.test(h2) && !/zählt F<sub>h<\/sub>/.test(h2), 'Hangwasser bis OK Gelände, zwei Schichten: Regelsatz mit m = 1'));
    const deep = sanitizeModel({ ...clone(base), gws: 1 });
    const h3 = slopeSolution(deep, core.computeSlope(deep), { mode: 'explain', decimals: 2 }).html;
    checks.push(check(/obersten Schicht zählt F<sub>h<\/sub>/.test(h3) && !/ist m = 1/.test(h3), 'Hangwasser mit Flurabstand, zwei Schichten: Regelsatz mit Anteil m'));
    // nur die oberste Schicht liegt in der Böschungsfläche, die zweite ganz unter dem Fuss: kein Anteil m (Entscheid vom
    // 21.12.2026), es zählt F_w – mit d = 0 wie mit Flurabstand
    const below = (gws, lng) => {
      setLanguage(lng, { store: false });
      const model = sanitizeModel({ ...clone(base), gws, layers: [{ ...clone(base.layers[0]), h: 6 }, clone(base.layers[1])] });
      const sl = core.computeSlope(model);
      const html = slopeSolution(model, sl, { mode: 'exam', decimals: 2 }).html;
      setLanguage('de', { store: false });
      return { inf: sl.infinite, text: html.replace(/<sub>([^<]*)<\/sub>/g, '_$1') };
    };
    const zero = below(0, 'de');
    checks.push(check(zero.inf.rows.length === 1 && zero.inf.governing.case === 'wet' && zero.inf.rows[0].m === null
      && zero.text.includes('Das Wasser erreicht die Böschung: massgebend ist F mit Strömung parallel zum Hang (F_w)') && !zero.text.includes('(d = 0)') && !/F_h/.test(zero.text), 'Hangwasser bis OK Gelände, zweite Schicht unter dem Fuss: F_w'));
    const zeroEn = below(0, 'en').text;
    checks.push(check(zeroEn.includes('The water reaches the slope face: F with seepage parallel to the slope governs (F_w).') && !/F_h/.test(zeroEn), 'dasselbe auf Englisch'));
    // gleicher Boden über zwei Schichten (2 + 1 m) ohne Kohäsion: Satz „zählt als eine“, m mit h₁ = 3 m (DE/EN)
    const same = (lng) => {
      setLanguage(lng, { store: false });
      const model = sanitizeModel({ ...clone(base), gws: 1.75, layers: [{ ...clone(base.layers[0]), h: 2, c: 0 }, { ...clone(base.layers[0]), id: 1, h: 1, c: 0 }, { ...clone(base.layers[1]), id: 2 }] });
      const html = slopeSolution(model, core.computeSlope(model), { mode: 'explain', decimals: 2 }).html;
      setLanguage('de', { store: false });
      return html.replace(/<sub>([^<]*)<\/sub>/g, '_$1');
    };
    const [sameDe, sameEn] = [same('de'), same('en')];
    checks.push(check(sameDe.includes('Gleicher Boden in mehreren Schichten zählt als eine.') && sameDe.includes('3.00 - 1.75') && sameDe.includes('Für den Boden der obersten Schicht zählt F_h')
      && sameEn.includes('The same soil in several layers counts as one.') && sameEn.includes('For the soil of the top layer F_h counts'), 'gleicher Boden 2 + 1 m, Hangwasser: Satz „zählt als eine“ und m mit h_1 = 3 (DE/EN)'));
    const one1 = below(1, 'de');
    const one1En = below(1, 'en').text;
    checks.push(check(one1.inf.rows.length === 1 && one1.inf.governing.case === 'wet' && one1.text.includes('Hangwasser mit Flurabstand d, aber nur eine Schicht in der Böschungsfläche: Es zählt F_w') && !one1.text.includes('F_m =')
      && one1En.includes('Seepage line at a depth d, but only one layer in the slope face: F_w'), 'Hangwasser mit Flurabstand 1 m, zweite Schicht unter dem Fuss: Satz zu F_w (DE/EN)'));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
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

// ---------- Eigener Gleitkreis (sl.ownCircle) ----------
// Frei gewählte Kreise zu den Böschungsbeispielen und zu eigenen Böschungen. Je Fall in allen Stufen, beiden Sprachen
// und 0–4 Stellen: genau ein Schritt „Eigener Gleitkreis (Kontrolle)“ direkt vor dem Nachweis, M_e und R_e wie
// eingegeben, Ein- und Austritt, Satz zu b_min, Lamellenzeilen data-own-slice (Übersicht zugeklappt), Iteration nur in
// Prüfung und Erklärt, F_eigen mit Σ/Σ, Vergleich mit F_min bzw. F_d (<, ≈, >) und der passende Satz, „Wozu …?“ nur in
// Erklärt; ein ungültiger Kreis zeigt nur die Eingabe und den Grund. Alle übrigen Schritte bleiben Zeichen für Zeichen
// wie ohne eigenen Kreis (bis auf die Nummer des Nachweises).
const OWN_TITLE = /<h3><span class="sol-num">\d+<\/span>(?:Eigener Gleitkreis \(Kontrolle\)|User-defined slip circle \(check\))<\/h3>/;
const ownSections = (html) => sectionsOf(html).filter((s) => OWN_TITLE.test(s));
const noNums = (html) => html.replace(/<span class="sol-num">\d+<\/span>/g, '');
const signed = (text) => Number(String(text).replace('−', '-'));
const exampleModel = (id, sia = false) => {
  const ex = EXAMPLES.find((e) => e.id === id);
  return sia ? siaModel(ex.model) : sanitizeModel(clone(ex.model));
};
// Deckschicht ohne Kohäsion: Seit dem Entscheid vom 21.12.2026 (Frage 9) ist F∞ der Deckschicht massgebend; mit c = 0.2
// (softTop(m, 0.2)) findet die Suche seit N1/N3 selbst einen schmalen Kreis in ihr. edgeLoad: Auflast an der Kante, der schmale eigene
// Kreis darunter ist ungünstiger als der gesuchte
const edgeLoad = (method = 'char') => bermModel({ H: 6, q: 60 }, [bermLayer(0, 10, 19, 36, 5)], { angle: 26.57, method });
const softTop = (method = 'char', c = 0) => bermModel({ H: 6 }, [bermLayer(0, 0.7, 18, 21, c), bermLayer(1, 10, 20, 37, 12)], { angle: 34, method });
const looseSand = () => bermModel({ H: 6 }, [bermLayer(0, 10, 18, 32, 0)], { angle: 33.69 });
// own: Kreis { x, y, R } oder 'prefill' (Vorbelegung der Oberfläche: gesuchter Kreis auf 0.01 m gerundet)
// expect: rel '<' | '>' | '≈' (fehlt: '≈' oder '>'), narrow/deep/outside, entry/exit (Lage, deutsch), reason (ungültig)
const OWN_SOL_CASES = [
  { name: 'Eigener Kreis: boeschung-lehm, tiefer Kreis (−3 | 9 | 11)', model: () => exampleModel('boeschung-lehm'), own: { x: -3, y: 9, R: 11 }, expect: { rel: '>', entry: 'auf der Krone', exit: 'vor dem Fuss' } },
  { name: 'Eigener Kreis: boeschung-lehm, Vorbelegung (gesuchter Kreis gerundet)', model: () => exampleModel('boeschung-lehm'), own: 'prefill', expect: {} },
  { name: 'Eigener Kreis: boeschung-gws-auflast, Kreis mit Austritt in der Böschung (−2 | 10 | 12.5)', model: () => exampleModel('boeschung-gws-auflast'), own: { x: -2, y: 10, R: 12.5 }, expect: { rel: '>', entry: 'auf der Krone', exit: 'auf der Böschung' } },
  { name: 'Eigener Kreis: boeschung-gws-auflast, Vorbelegung', model: () => exampleModel('boeschung-gws-auflast'), own: 'prefill', expect: { rel: '≈' } },
  { name: 'Eigener Kreis: boeschung-hangwasser, tiefer Kreis (−4.5 | 7.5 | 9)', model: () => exampleModel('boeschung-hangwasser'), own: { x: -4.5, y: 7.5, R: 9 }, expect: { rel: '>' } },
  { name: 'Eigener Kreis: boeschung-berme, Vorbelegung (Austritt knapp über der Berme)', model: () => exampleModel('boeschung-berme'), own: 'prefill', expect: { exit: 'auf der Böschung' } },
  { name: 'Eigener Kreis: boeschung-berme, Austritt auf der Berme (−4.2 | 9.5 | 6.6)', model: () => exampleModel('boeschung-berme'), own: { x: -4.2, y: 9.5, R: 6.6 }, expect: { rel: '>', entry: 'auf der Krone', exit: 'auf der Berme 1' } },
  { name: 'Eigener Kreis: boeschung-berme, tiefer Kreis über die Berme (−3 | 9 | 11)', model: () => exampleModel('boeschung-berme'), own: { x: -3, y: 9, R: 11 }, expect: { rel: '>', exit: 'vor dem Fuss' } },
  { name: 'Eigener Kreis: boeschung-gws-auflast (SIA 267), (−2 | 10 | 12.5)', model: () => exampleModel('boeschung-gws-auflast', true), own: { x: -2, y: 10, R: 12.5 }, expect: { rel: '>' } },
  { name: 'Eigener Kreis: boeschung-hangwasser (SIA 267), Vorbelegung', model: () => exampleModel('boeschung-hangwasser', true), own: 'prefill', expect: { rel: '≈' } },
  { name: 'Eigener Kreis: Auflast an der Kante, schmaler Kreis (−0.16 | 6.12 | 0.34) ungünstiger', model: () => edgeLoad(), own: { x: -0.16, y: 6.12, R: 0.34 }, expect: { rel: '<', narrow: true, deep: false, outside: false } },
  { name: 'Eigener Kreis: Auflast an der Kante (SIA 267), schmaler Kreis ungünstiger', model: () => edgeLoad('sia267'), own: { x: -0.16, y: 6.12, R: 0.34 }, expect: { rel: '<', narrow: true, deep: false, outside: false } },
  { name: 'Eigener Kreis: weiche Deckschicht (c = 0.2), gesuchter schmaler Kreis ungünstiger', model: () => softTop('char', 0.2), own: { x: -1.46, y: 10.38, R: 5.05 }, expect: { rel: '>', narrow: true, deep: false, outside: false } },
  { name: 'Eigener Kreis: weiche Deckschicht (c = 0.2, SIA 267), gesuchter schmaler Kreis ungünstiger', model: () => softTop('sia267', 0.2), own: { x: -1.46, y: 10.38, R: 5.05 }, expect: { rel: '>', narrow: true, deep: false, outside: false } },
  // Frage 9 (21.12.2026): F∞ der Schicht ohne Kohäsion ist massgebend, der eigene Kreis liegt darüber (vorher je „<“)
  { name: 'Eigener Kreis: weiche Deckschicht (c = 0), F∞ massgebend, schmaler Kreis darüber', model: () => softTop(), own: { x: -1.46, y: 10.38, R: 5.05 }, expect: { rel: '>', narrow: true, deep: false, outside: false } },
  { name: 'Eigener Kreis: weiche Deckschicht (c = 0, SIA 267), F∞,d massgebend', model: () => softTop('sia267'), own: { x: -1.46, y: 10.38, R: 5.05 }, expect: { rel: '>', narrow: true, deep: false, outside: false } },
  { name: 'Eigener Kreis: Sand, ferner Mittelpunkt (−59.97 | 86.21 | 100.15), F∞ massgebend', model: () => looseSand(), own: { x: -59.97, y: 86.21, R: 100.15 }, expect: { rel: '>', narrow: false, deep: true, outside: true } },
  { name: 'Eigener Kreis: boeschung-gws-auflast, ungültig (−4.5 | 7.5 | 9) – schneidet das Gelände nicht zweimal', model: () => exampleModel('boeschung-gws-auflast'), own: { x: -4.5, y: 7.5, R: 9 }, expect: { reason: 'cuts' } },
  { name: 'Eigener Kreis: Kreis auf der Krone (12 | 7 | 6) – treibt nicht zum Fuss', model: () => bermModel({ H: 6 }, [bermLayer(0, 10, 19, 28, 6)], { angle: 40 }), own: { x: 12, y: 7, R: 6 }, expect: { reason: 'drive' } },
];
const OWN_REASON_TEXT = {
  cuts: ['schneidet das Gelände nicht zweimal', 'does not cut the ground twice'],
  drive: ['treibt nicht zum Fuss hin', 'does not drive towards the toe'],
};

// Inhalt des Schritts „Eigener Gleitkreis“ und Gleichheit der übrigen Schritte; baseModel/base = Modell und SL ohne
// eigenen Kreis
function ownSolutionChecks(name, model, sl, baseModel, base, expect) {
  const checks = [];
  const keep = lang();
  const oc = sl.ownCircle;
  const valid = Boolean(oc && oc.valid);
  const design = Boolean(sl.design);
  // verglichen wird mit dem massgebenden F: Kreis oder F∞ einer Schicht ohne Kohäsion (Entscheid vom 21.12.2026, Frage 9)
  const infGov = sl.governs === 'infinite';
  const infNr = infGov ? sl.infinite.governing.nr : null;
  const Fmin = infGov ? sl.F : sl.circle.F;
  const cmp = oc && oc.compare;
  const rel = !valid ? null : cmp && cmp.lower ? '<' : Math.abs(oc.F - Fmin) <= 1e-4 ? '≈' : '>';
  // Rechnung: der eigene Kreis ändert nichts am Rest (SL ohne ownCircle und ohne seine Meldungen gleich wie base)
  const rest = { ...sl, warnings: sl.warnings.filter((w) => !/^slOwnCircle/.test(w.code)) };
  delete rest.ownCircle;
  checks.push(check(JSON.stringify(rest) === JSON.stringify(base), `${name}: Rechnung ohne sl.ownCircle und seine Meldungen gleich wie ohne eigenen Kreis`));
  if (expect.reason) checks.push(check(!valid && oc.reason === expect.reason, `${name}: ungültig mit Grund „${oc && oc.reason}“ (erwartet ${expect.reason})`));
  else {
    checks.push(check(valid && rel === (expect.rel || rel) && (expect.rel || rel !== '<'), `${name}: gültig, F_eigen = ${valid ? fixed(oc.F, 4) : '?'} ${rel} ${fixed(Fmin, 4)}`));
    if ('narrow' in expect) {
      checks.push(check(cmp && cmp.narrow === expect.narrow && cmp.deep === expect.deep && cmp.outside === expect.outside,
        `${name}: Gründe narrow/deep/outside = ${cmp ? [cmp.narrow, cmp.deep, cmp.outside].join('/') : '?'}`));
    }
  }
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const de = lng === 'de';
      const own = de ? 'eigen' : 'own';
      const e = de ? 'e' : 'own';
      for (const mode of MODES) {
        for (const decimals of mode === 'exam' ? [0, 1, 2, 3, 4] : [2]) {
          const tag = `${name} [${lng}, ${mode}, ${decimals} St.]`;
          const opts = { mode, decimals, start: 1, lang: lng, sketch: { style: 'simple' } };
          const out = slopeSolution(model, sl, opts);
          const ref = slopeSolution(baseModel, base, opts);
          const html = out.html;
          const secs = sectionsOf(html);
          const found = ownSections(html);
          const sec = found[0] || '';
          const at = secs.indexOf(sec);
          checks.push(check(found.length === 1 && at === secs.length - 2 && out.steps === ref.steps + 1 && sec.includes(de ? 'Eigener Gleitkreis (Kontrolle)' : 'User-defined slip circle (check)'),
            `${tag}: ein Schritt „${de ? 'Eigener Gleitkreis (Kontrolle)' : 'User-defined slip circle (check)'}“ direkt vor dem Nachweis (${at + 1} von ${secs.length})`));
          // alle übrigen Schritte Zeichen für Zeichen wie ohne eigenen Kreis
          checks.push(check(sec && noNums(html.replace(sec, '')) === noNums(ref.html), `${tag}: ohne diesen Schritt dasselbe HTML wie ohne eigenen Kreis`));
          const bad = sec.match(/NaN|undefined|\bnull\b|\[object|Infinity/);
          checks.push(check(!bad, `${tag}: Schritt ohne NaN/undefined${bad ? ` – „${bad[0]}“` : ''}`));
          const tex = texLines(sec).map((l) => l.tex);
          // Eingabe M_e (x | y) und R_e wie eingegeben
          const mRe = new RegExp(`^M_\\{\\\\text\\{${e}\\}\\}\\\\,\\(x \\\\mid y\\) = \\((-?[\\d.]+) \\\\mid (-?[\\d.]+)\\)\\\\,\\\\text\\{m\\},\\\\qquad R_\\{\\\\text\\{${e}\\}\\} = ([\\d.]+)\\\\,\\\\text\\{m\\}$`);
          const mm = tex.map((t) => t.match(mRe)).find(Boolean);
          const inp = oc.input || {};
          checks.push(check(mm && shownNear(mm[1], inp.x) && shownNear(mm[2], inp.y) && shownNear(mm[3], inp.R),
            `${tag}: M_${e} (${mm ? `${mm[1]} | ${mm[2]}` : '?'}), R_${e} = ${mm ? mm[3] : '?'} wie eingegeben (${inp.x} | ${inp.y}), ${inp.R}`));
          const why = sec.includes(de ? 'Wozu einen eigenen Kreis prüfen?' : 'Why check your own circle?');
          if (!valid) {
            const text = OWN_REASON_TEXT[expect.reason] || ['', ''];
            checks.push(check(sec.includes(de ? 'Er wird nicht gerechnet; Suche und Nachweis gelten unverändert.' : 'It is not computed; the search and the check remain unchanged.') && sec.includes(text[de ? 0 : 1]),
              `${tag}: ungültig – Meldung mit Grund „${text[de ? 0 : 1]}“`));
            checks.push(check(!sec.includes('data-own-slice') && !tex.some((t) => t.startsWith(`F_{\\text{${own}}`)) && !why,
              `${tag}: ungültig – keine Lamellen, kein F_${own}, kein „Wozu …?“`));
            continue;
          }
          // Ein- und Austritt mit Lage und Koordinaten
          const pt = '\\((−?[\\d.]+) \\| (−?[\\d.]+)\\) m';
          const ee = sec.match(new RegExp(de ? `Eintritt \\(rechts, ([^)]+)\\) bei ${pt}, Austritt \\(links, ([^)]+)\\) bei ${pt}; Breite des Gleitkörpers ([\\d.]+) m`
            : `Entry \\(right, ([^)]+)\\) at ${pt}, exit \\(left, ([^)]+)\\) at ${pt}; width of the sliding body ([\\d.]+) m`));
          const eeOk = ee && shownNear(signed(ee[2]), oc.entry.x) && shownNear(signed(ee[3]), oc.entry.y) && shownNear(signed(ee[5]), oc.exit.x)
            && shownNear(signed(ee[6]), oc.exit.y) && shownNear(ee[7], oc.width) && (!de || !expect.entry || ee[1] === expect.entry) && (!de || !expect.exit || ee[4] === expect.exit);
          checks.push(check(eeOk, `${tag}: Eintritt ${ee ? `(${ee[1]}) ${ee[2]} | ${ee[3]}` : '?'}, Austritt ${ee ? `(${ee[4]}) ${ee[5]} | ${ee[6]}` : '?'}, Breite ${ee ? ee[7] : '?'}`));
          // b_min gilt nicht; schmaler als b_min eigens gesagt
          const narrow = oc.width < oc.minWidth - 1e-9;
          const bText = de ? (narrow ? 'Der Gleitkörper ist schmaler als b<sub>min</sub>' : 'Für den eigenen Kreis gilt b<sub>min</sub>')
            : (narrow ? 'The sliding body is narrower than b<sub>min</sub>' : 'For your own circle b<sub>min</sub>');
          checks.push(check(sec.includes(bText) && sec.includes(de ? 'Die Mindestbreite begrenzt nur die Suche.' : 'the minimum width only limits the search.'),
            `${tag}: Satz zu b_min (${narrow ? 'schmaler' : 'nicht schmaler'} als b_min = ${fixed(oc.minWidth, 2)} m)`));
          // Lamellen: Anzahl im Satz und in der Tabelle, Übersicht zugeklappt
          const rows = (sec.match(/<tr data-own-slice="\d+">/g) || []).length;
          const boxed = /<details class="sol-details gb-sol-slices-box">[\s\S]*?<tr data-own-slice=/.test(sec);
          checks.push(check(rows === oc.slices.length && boxed === (mode === 'overview') && sec.includes(de ? `${rows} Lamellen, Formeln und Iteration` : `${rows} slices, formulas and iteration`)
            && !/<tr data-slice=/.test(sec), `${tag}: ${rows} Zeilen data-own-slice = ${oc.slices.length}, ${mode === 'overview' ? 'zugeklappt' : 'offen'}`));
          // Iteration nur in Prüfung und Erklärt (ohne den Satz zu Start und Schluss)
          const iter = tex.some((t) => t.startsWith('F_{0} = '));
          checks.push(check(iter === (mode !== 'overview') && !sec.includes(de ? 'Start mit F' : 'Start with F'), `${tag}: Iteration ${mode === 'overview' ? 'nicht gezeigt' : 'gezeigt'}`));
          // F_eigen = Σ/Σ und der Vergleich mit F_min bzw. F_d
          const idx = design ? ',d' : '';
          const fRe = new RegExp(`^F_\\{\\\\text\\{${own}\\}${idx}\\} = \\\\dfrac\\{\\\\sum [^]*?\\} = \\\\dfrac\\{(-?[\\d.]+)\\}\\{(-?[\\d.]+)\\} (=|\\\\approx) \\\\underline\\{\\\\underline\\{(-?[\\d.]+)\\}\\}$`);
          const fm = tex.map((t) => t.match(fRe)).find(Boolean);
          let fOk = false;
          if (fm) {
            const a = Number(fm[1]);
            const b = Number(fm[2]);
            const tol = (0.5 * 10 ** -digitsOf(fm[1])) / Math.abs(b) + (Math.abs(a) * 0.5 * 10 ** -digitsOf(fm[2])) / (b * b) + 1e-5 * Math.max(1, oc.F) + 1e-9;
            fOk = Math.abs(a / b - oc.F) <= tol && shownNear(fm[4], oc.F) && digitsOf(fm[4]) >= Math.max(2, decimals);
          }
          checks.push(check(fOk, `${tag}: F_${own}${idx} = ${fm ? `${fm[1]}/${fm[2]} ${fm[3]} ${fm[4]}` : '(fehlt)'} passt zu ${fixed(oc.F, 6)}`));
          const cRe = new RegExp(`^F_\\{\\\\text\\{${own}\\}${idx}\\} = ([\\d.]+) (<|\\\\approx|>) ([\\d.]+) = F_\\{${design ? 'd' : '\\\\min'}\\}$`);
          const cm = tex.map((t) => t.match(cRe)).find(Boolean);
          const shownRel = cm ? (cm[2] === '\\approx' ? '≈' : cm[2]) : null;
          const cOk = cm && shownRel === rel && cm[1] === (fm && fm[4]) && shownNear(cm[1], oc.F) && shownNear(cm[3], Fmin) && digitsOf(cm[1]) === digitsOf(cm[3])
            && (rel === '≈' ? digitsOf(cm[1]) === Math.max(2, decimals) : cm[1] !== cm[3]);
          checks.push(check(cOk, `${tag}: Vergleich ${cm ? `${cm[1]} ${shownRel} ${cm[3]}` : '(fehlt)'} = F_${design ? 'd' : 'min'} (erwartet ${rel})`));
          if (rel === '<') {
            const reasons = [
              [cmp.narrow, de ? 'schmaler als b<sub>min</sub>' : 'narrower than b<sub>min</sub>'],
              [cmp.deep, de ? 'reicht unter die Suchtiefe' : 'reaches below the search depth'],
              [cmp.outside, de ? 'ausserhalb des Suchbereichs' : 'outside the search range'],
            ];
            const stays = infGov ? (de ? 'Das Urteil bleibt bei der unendlich langen Böschung.' : 'The verdict stays with the infinite slope.')
              : (de ? 'Das Urteil bleibt bei ihm.' : 'The verdict stays with it.');
            const textOk = sec.includes(stays)
              && sec.includes(de ? 'solche Kreise lässt die Suche aus.' : 'the search leaves such circles out.')
              && reasons.every(([on, text]) => on === sec.split(de ? 'Eigener Gleitkreis:' : 'Your own slip circle:').slice(1).join('').includes(text));
            checks.push(check(textOk, `${tag}: Satz „ungünstiger als der gesuchte Kreis“ mit den Gründen, Urteil beim gesuchten Kreis`));
          } else {
            const remains = infGov ? (de ? `Die unendlich lange Böschung (Schicht ${infNr}) bleibt massgebend; das Urteil gilt für sie.` : `The infinite slope (layer ${infNr}) remains governing; the verdict applies to it.`)
              : (de ? 'Der Kreis aus der Suche bleibt massgebend; das Urteil gilt für ihn.' : 'The circle found by the search still governs; the verdict applies to it.');
            checks.push(check(sec.includes(remains)
              && !sec.includes(de ? 'Das Urteil bleibt bei ihm.' : 'The verdict stays with it.'), `${tag}: „${remains.split(';')[0]}“`));
          }
          checks.push(check(why === (mode === 'explain') && verdictOf(sec) === '', `${tag}: „Wozu …?“ nur in Erklärt, kein Urteil im Schritt`));
          if (design) {
            const plainPhi = tex.find((t) => /\\varphi(?!_d|_\{d|,d)/.test(t));
            checks.push(check(sec.includes('<th class="num">φ<sub>d</sub></th>') && sec.includes('<th class="num">c<sub>d</sub></th>') && !plainPhi,
              `${tag}: Bemessungswerte – Tabelle mit φ_d und c_d${plainPhi ? ` – „${plainPhi}“` : ''}`));
          }
        }
      }
    }
  } catch (error) {
    checks.push(check(false, `${name}: Ausnahme ${error && error.stack ? error.stack : error}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Ohne eigenen Kreis unverändert: ownCircle null und fehlendes Feld geben dieselbe Rechnung und dieselben Ausgaben, sl
// trägt dann kein Feld ownCircle; Lösungsweg und Karte erwähnen den eigenen Kreis nicht.
function ownAbsentChecks(core, models) {
  const checks = [];
  for (const { name, model } of models) {
    const without = clone(model);
    delete without.slope.ownCircle;
    const slNull = core.computeSlope(model);
    const slNone = core.computeSlope(without);
    checks.push(check(model.slope.ownCircle === null && JSON.stringify(slNull) === JSON.stringify(slNone) && !('ownCircle' in slNull)
      && !slNull.warnings.some((w) => /^slOwnCircle/.test(w.code)), `${name}: ownCircle null und ohne Feld – gleiche Rechnung, kein sl.ownCircle`));
    const diff = sameOutputs(model, slNull, slNone, without);
    checks.push(check(!diff.length, `${name}: null und ohne Feld – Lösungsweg, Karte, Kopfzeile, Skizze, Eigene Lösung gleich${diff.length ? ` – anders: ${diff.join(', ')}` : ''}`));
    const keep = lang();
    let quiet = true;
    try {
      for (const lng of LANGS) {
        setLanguage(lng, { store: false });
        for (const [mode, decimals] of CHAR_STAGES) if (/Eigener Gleitkreis|Your own slip circle|data-own-slice|text\{eigen\}|text\{own\}/.test(slopeSolution(model, slNull, { mode, decimals }).html)) quiet = false;
        if (/Eigener Gleitkreis|Your own slip circle/.test(slopeHtml(slNull, { decimals: 2 }))) quiet = false;
      }
    } finally {
      setLanguage(keep, { store: false });
    }
    checks.push(check(quiet, `${name}: ohne eigenen Kreis kein Schritt und keine Karte „Eigener Gleitkreis“`));
  }
  return checks;
}

// ---------- Freie Gleitfläche nach Spencer (sl.free) ----------
// Beispiele und eigene, frei gewählte Böschungen mit dem Umschalter. Je Fall in allen Stufen, beiden Sprachen und 0–4
// Stellen: ein Abschnitt slopeFree mit drei Schritten direkt vor dem Nachweis, die Schritte davor wie ohne Umschalter
// (bis auf „Iteration und Sicherheit“ des Kreises und den eigenen Kreis, die mit dem massgebenden F vergleichen), die
// Zahlen passen zu sl.free (Fläche, Lamellen, Iteration, θ, F, Restsummen, Zwischenkräfte), und der Nachweis nennt die
// massgebende Methode.
const FREE_PART = 'data-part="slopeFree"';
const PROOF_PART = 'data-part="slopeProof"';
const titleOf = (sec) => (sec.match(/<h3><span class="sol-num">\d+<\/span>([^<]*)<\/h3>/) || [])[1] || '';
const freeModel = (model, extra = {}) => sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), freeSurface: true, ...extra } });
const FREE_TITLES = {
  de: ['Ungünstigste freie Gleitfläche', 'Lamellen nach Spencer', 'Kräfte- und Momentengleichgewicht'],
  en: ['Least favourable free slip surface', 'Slices (Spencer)', 'Equilibrium of forces and moments'],
};
// Schritte, die mit der freien Fläche anders sein dürfen: Iteration des Kreises (Stellen) und eigener Kreis (Vergleich)
const FREE_OPEN = ['Iteration und Sicherheit', 'Iteration and factor of safety', 'Eigener Gleitkreis (Kontrolle)', 'User-defined slip circle (check)'];
const minus = (text) => String(text).replace(/^-/, '−');
// Ton mit φ = 0 (nur Kohäsion), frei gewählt: β = 30° gibt eine massgebende freie Fläche mit Hinweis slFreeCohesive.
// Ohne zulässige Fläche (sl.free = null, slFreeNone): fast lotrechter Schlamm (β = 85°, φ = 0, c 0.5). Bei β 80°, φ 5°,
// c 60 (bis 20.12.2026) und Ton β = 60° (bis 10.12.2026) findet die Suche jetzt eine
const clayModel = (angle) => bermModel({ H: 5 }, [bermLayer(0, 10, 18, 0, 26)], { angle, freeSurface: true });
const noFreeModel = () => bermModel({ H: 3 }, [bermLayer(0, 50, 19, 0, 0.5)], { angle: 85, freeSurface: true });
// expect: governs ('free' | 'circle' | 'infinite'), cohesive (Hinweis slFreeCohesive), own (eigener Kreis dabei)
const FREE_SOL_CASES = [
  { name: 'Spencer: boeschung-lehm', model: () => freeModel(exampleModel('boeschung-lehm')), expect: { cohesive: false } },
  { name: 'Spencer: boeschung-gws-auflast', model: () => freeModel(exampleModel('boeschung-gws-auflast')), expect: { cohesive: false } },
  { name: 'Spencer: boeschung-hangwasser', model: () => freeModel(exampleModel('boeschung-hangwasser')), expect: {} },
  { name: 'Spencer: boeschung-berme', model: () => freeModel(exampleModel('boeschung-berme')), expect: {} },
  { name: 'Spencer: boeschung-weiche-schicht', model: () => freeModel(exampleModel('boeschung-weiche-schicht')), expect: { governs: 'free' } },
  { name: 'Spencer: boeschung-gws-auflast (SIA 267)', model: () => freeModel(exampleModel('boeschung-gws-auflast', true)), expect: {} },
  { name: 'Spencer: boeschung-hangwasser (SIA 267)', model: () => freeModel(exampleModel('boeschung-hangwasser', true)), expect: {} },
  {
    name: 'Spencer: dünne weiche Schicht knapp unter dem Fuss (frei gewählt)',
    model: () => bermModel({ H: 6 }, [bermLayer(0, 6.5, 19, 31, 6), bermLayer(1, 0.5, 18.5, 13, 2), bermLayer(2, 10, 20.5, 34, 15)], { angle: 30, freeSurface: true }),
    expect: { governs: 'free', cohesive: false },
  },
  // Frage 9 (21.12.2026): F∞ des Sands ist massgebend (vorher der Kreis); der Sand mit GWS behält den Kreis als massgebend
  { name: 'Spencer: Sand ohne Kohäsion (nur Reibung)', model: () => freeModel(looseSand()), expect: { governs: 'infinite', cohesive: false } },
  { name: 'Spencer: Sand mit GWS 4 m unter der Krone (H 6, φ 33°, γ 19, β 25°), Kreis unter F∞', model: () => bermModel({ H: 6, gws: 4 }, [bermLayer(0, 10, 19, 33, 0)], { angle: 25, freeSurface: true }), expect: { governs: 'circle', cohesive: false } },
  { name: 'Spencer mit eigenem Kreis: Sand, F∞ massgebend', model: () => freeModel(looseSand(), { ownCircle: { x: -59.97, y: 86.21, R: 100.15 } }), expect: { governs: 'infinite', own: true } },
  { name: 'Spencer: Ton mit φ = 0 (H 5, c 26, γ 18, β 30°)', model: () => clayModel(30), expect: { governs: 'free', cohesive: true } },
  { name: 'Spencer mit eigenem Kreis: boeschung-lehm (−3 | 9 | 11)', model: () => freeModel(exampleModel('boeschung-lehm'), { ownCircle: { x: -3, y: 9, R: 11 } }), expect: { own: true } },
  // Zugriss (frei gewählt, GWS 1.5 m unter der Krone): trocken und mit Wasser im Riss. Beim ersten gibt es ohne Riss keine
  // brauchbare Lösung: Bis zum 20.12.2026 fiel die Fläche weg
  {
    name: 'Spencer mit Zugriss, trocken, ohne Riss unlösbar, Kreis massgebend (H 6, c 40, φ 10°, γ 19, β 80°)',
    model: () => bermModel({ H: 6 }, [bermLayer(0, 50, 19, 10, 40)], { angle: 80, freeSurface: true }),
    expect: { crack: true, water: false },
  },
  {
    name: 'Spencer mit Zugriss, trocken (H 5, c 6, φ 20°, γ 18, β 60°, GWS 1.5)',
    model: () => bermModel({ H: 5, gws: 1.5 }, [bermLayer(0, 10, 18, 20, 6)], { angle: 60, freeSurface: true }),
    expect: { governs: 'free', crack: true, water: false },
  },
  {
    name: 'Spencer mit Zugriss und Wasser im Riss (H 5, c 15, φ 25°, γ 18, β 50°, GWS 1.5)',
    model: () => bermModel({ H: 5, gws: 1.5 }, [bermLayer(0, 10, 18, 25, 15)], { angle: 50, freeSurface: true }),
    expect: { governs: 'free', crack: true, water: true },
  },
];
// Zellen einer Tabellenzeile (Text)
const cellsOf = (row) => [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
const rowsOf = (html, attr) => [...html.matchAll(new RegExp(`<tr ${attr}="(\\d+)">([\\s\\S]*?)</tr>`, 'g'))].map((m) => ({ k: Number(m[1]), cells: cellsOf(m[2]) }));
const zeroShown = (text) => /^0(\.0+)?$/.test(String(text));
const cohesiveText = (de) => (de ? 'Die freie Gleitfläche liegt ganz in Boden mit φ ≤ 5° (fast nur Kohäsion).' : 'The free slip surface lies entirely in soil with φ ≤ 5° (almost cohesion only).');

// Inhalt des Abschnitts Spencer und des Nachweises; baseModel/base = dasselbe ohne Umschalter
function freeSolutionChecks(name, model, sl, baseModel, base, expect) {
  const checks = [];
  const keep = lang();
  const j = sl.free;
  const design = Boolean(sl.design);
  const governs = sl.governs === 'free';
  // F∞ einer Schicht ohne Kohäsion zählt im Urteil (Entscheid vom 21.12.2026, Frage 9) und kann massgebend sein
  const infGov = sl.governs === 'infinite';
  const ig = sl.infinite && sl.infinite.governing;
  const Finf = ig && ig.counts ? ig.F : Infinity;
  const idx = design ? ',d' : '';
  const cohesive = (sl.warnings || []).some((w) => w.code === 'slFreeCohesive');
  // Rechnung: Kreis, Starrkörper und Überschlag wie ohne Umschalter; F = min(F_Kreis, F_Spencer, F∞ ohne Kohäsion)
  const sameRest = JSON.stringify(sl.circle) === JSON.stringify(base.circle) && JSON.stringify(sl.wedge) === JSON.stringify(base.wedge)
    && JSON.stringify(sl.infinite) === JSON.stringify(base.infinite);
  checks.push(check(j && j.method === 'spencer' && sameRest && nearly(sl.F, Math.min(sl.circle.F, j.F, Finf), 1e-12) && governs === (j.F < sl.circle.F && !infGov)
    && infGov === (Finf < Math.min(sl.circle.F, j.F))
    && (!expect.governs || sl.governs === expect.governs) && (expect.cohesive === undefined || cohesive === expect.cohesive) && (!cohesive || governs),
  `${name}: F_Spencer = ${j ? fixed(j.F, 4) : '?'} (θ = ${j ? fixed(j.theta, 2) : '?'}°), F_Kreis = ${fixed(sl.circle.F, 4)}, massgebend ${sl.governs}${cohesive ? ', Hinweis φ = 0' : ''}`));
  if (!j) return checks;
  const ck = j.crack || null;
  const wet = ck && ck.Pw > 0 ? ck : null;
  if (expect.crack !== undefined) {
    // Die Regel steht im Lösungsweg und auf der Karte: Ort mit dem kleinsten F, höchstens so tief wie die Zugzone
    for (const code of ck ? ['de', 'en'] : []) {
      setLanguage(code);
      const [step, card] = [slopeSolution(model, sl, { mode: 'exam', decimals: 2 }).html, slopeHtml(sl, {})];
      const want = code === 'de' ? ['kann oben lotrecht aufreissen', 'wo F am kleinsten wird, höchstens so tief wie die Zugzone'] : ['may crack vertically near the top', 'where F becomes smallest, at most as deep as the'];
      checks.push(check([step, card].every((html) => want.every((t) => html.replace(/&nbsp;|\u00a0/g, ' ').includes(t))), `${name} [${code}]: Regel des Zugrisses im Lösungsweg und auf der Karte`));
    }
    setLanguage(keep);
    checks.push(check(Boolean(ck) === expect.crack && (expect.water === undefined || Boolean(wet) === expect.water)
      && (!ck || (nearly(j.entry.x, ck.x, 1e-12) && nearly(j.entry.y, ck.yTop, 1e-12) && nearly(j.nodes[j.nodes.length - 1].y, ck.yBottom, 1e-9))),
    `${name}: ${ck ? `Zugriss ${fixed(ck.depth, 3)} m bei x = ${fixed(ck.x, 3)}${wet ? `, Wasser h_w = ${fixed(ck.water, 3)} m, P_w = ${fixed(ck.Pw, 3)} kN/m` : ', trocken'}` : 'kein Zugriss'} (erwartet ${expect.crack ? 'Riss' : 'kein Riss'})`));
  }
  // Lösung im Gleichgewicht: Restsummen klein, Zwischenkräfte vom Austritt bis zum Eintritt, Z = 0 an beiden Enden
  const zs = j.interslice || [];
  checks.push(check(Math.abs(j.residuals.force) < 1e-3 && Math.abs(j.residuals.moment) < 1e-2 && zs.length === j.slices.length + 1
    && zs[0].Z === 0 && Math.abs(zs[zs.length - 1].Z) < 1e-3 && nearly(zs[0].x, j.exit.x, 1e-6) && nearly(zs[zs.length - 1].x, j.entry.x, 1e-6)
    && j.iterations.length >= 2 && Number.isFinite(j.iterations[0].theta) && nearly(j.iterations[j.iterations.length - 1].theta, j.theta, 1e-9),
  `${name}: ΣQ = ${j.residuals.force.toExponential(1)}, ΣM = ${j.residuals.moment.toExponential(1)}, ${zs.length} Zwischenkräfte (Z = 0 an beiden Enden), ${j.iterations.length} Iterationszeilen ab θ = ${fixed(j.iterations[0].theta, 3)}`));
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const de = lng === 'de';
      const titles = FREE_TITLES[lng];
      for (const mode of MODES) {
        for (const decimals of mode === 'exam' ? [0, 1, 2, 3, 4] : [2]) {
          const tag = `${name} [${lng}, ${mode}, ${decimals} St.]`;
          const mid = Math.max(2, decimals);
          const opts = { mode, decimals, start: 1, lang: lng, sketch: { style: 'simple' } };
          const out = slopeSolution(model, sl, opts);
          const ref = slopeSolution(baseModel, base, opts);
          const html = out.html;
          const iF = html.indexOf(FREE_PART);
          const iP = html.indexOf(PROOF_PART);
          const head = de ? 'Freie Gleitfläche nach Spencer' : 'Free slip surface (Spencer)';
          const secs = iF >= 0 && iP > iF ? sectionsOf(html.slice(iF, iP)) : [];
          checks.push(check(html.split(FREE_PART).length === 2 && html.includes(`${FREE_PART}>${head}</h3>`) && secs.length === 3 && secs.every((s, k) => titleOf(s) === titles[k])
            && out.steps === ref.steps + 3, `${tag}: Abschnitt „${head}“ mit drei Schritten vor dem Nachweis (${secs.map(titleOf).join(' · ')}), ${out.steps} = ${ref.steps} + 3 Schritte`));
          // die Schritte davor wie ohne Umschalter
          const before = (h, end) => sectionsOf(h.slice(0, end)).filter((s) => !FREE_OPEN.includes(titleOf(s))).map(noNums);
          const refProof = ref.html.indexOf(PROOF_PART);
          checks.push(check(JSON.stringify(before(html, iF)) === JSON.stringify(before(ref.html, refProof)), `${tag}: Schritte vor dem Abschnitt Spencer wie ohne Umschalter`));
          const [s1, s2, s3] = secs;
          if (!s3) continue;
          const all = secs.join('');
          const bad = all.match(/NaN|undefined|\bnull\b|\[object|Infinity|Janbu<\/h3>/);
          checks.push(check(!bad, `${tag}: Abschnitt ohne NaN/undefined${bad ? ` – „${bad[0]}“` : ''}`));

          // Schritt 1: Suche, Regeln, Ein- und Austritt, Breite, Dicke, Knoten
          const pt = '\\((−?[\\d.]+) \\| (−?[\\d.]+)\\) m';
          const ee = s1.match(new RegExp(de ? `Eintritt \\(rechts, ([^)]+)\\) bei ${pt}, Austritt \\(links, ([^)]+)\\) bei ${pt}; Breite des Gleitkörpers ([\\d.]+) m`
            : `Entry \\(right, ([^)]+)\\) at ${pt}, exit \\(left, ([^)]+)\\) at ${pt}; width of the sliding body ([\\d.]+) m`));
          const eeOk = ee && shownNear(signed(ee[2]), j.entry.x) && shownNear(signed(ee[3]), j.entry.y) && shownNear(signed(ee[5]), j.exit.x)
            && shownNear(signed(ee[6]), j.exit.y) && shownNear(ee[7], j.width);
          checks.push(check(eeOk, `${tag}: Eintritt ${ee ? `(${ee[1]}) ${ee[2]} | ${ee[3]}` : '?'}, Austritt ${ee ? `(${ee[4]}) ${ee[5]} | ${ee[6]}` : '?'}, Breite ${ee ? ee[7] : '?'}`));
          const bmm = s1.match(de ? /mindestens b<sub>min<\/sub> = ([\d.]+) m breit/ : /at least b<sub>min<\/sub> = ([\d.]+) m wide/);
          const tmm = s1.match(de ? /mindestens t<sub>min<\/sub> = b<sub>min<\/sub> \/ 5 = ([\d.]+) m dick/ : /at least t<sub>min<\/sub> = b<sub>min<\/sub> \/ 5 = ([\d.]+) m thick/);
          const ttm = s1.match(de ? /, Dicke t = ([\d.]+) m \(grösster lotrechter Abstand zum Gelände\)\./ : /, thickness t = ([\d.]+) m \(largest vertical distance to the ground surface\)\./);
          checks.push(check(bmm && tmm && ttm && shownNear(bmm[1], sl.geometry.minWidth) && nearly(j.minThickness, sl.geometry.minWidth / 5, 1e-12)
            && shownNear(tmm[1], j.minThickness) && shownNear(ttm[1], j.thickness) && j.thickness >= j.minThickness - 1e-9
            && s1.includes(de ? 'Ein dünnerer Streifen an der Oberfläche ist kein Gleitkörper' : 'A thinner strip at the surface is no sliding body')
            && s1.includes(de ? 'kein Abschnitt ist steiler als 85°' : 'no segment is steeper than 85°')
            && s1.includes(de ? `mindestens ${FREE_SURFACE.strip * 100}\u00a0% des waagrechten Abstands zum näheren Ende` : `at least ${FREE_SURFACE.strip * 100}\u00a0% of the horizontal distance to the nearer end`),
          `${tag}: Regeln b_min = ${bmm ? bmm[1] : '?'} m, t_min = b_min / 5 = ${tmm ? tmm[1] : '?'} m, Dicke t = ${ttm ? ttm[1] : '?'} m ≥ t_min, 85°, kein Streifen (2 %)`));
          // Grenzwinkel nach Rankine: je Schicht der Fläche 45° + φ/2 und −(45° − φ/2), passend zu φ (mit SIA 267 φ_d)
          const rk = [...s1.matchAll(/([\d.]+)° → ([\d.]+)° \/ −([\d.]+)°/g)];
          const used = new Set(j.slices.map((s) => s.nr));
          const layers = sl.geometry.layers.filter((l) => used.has(l.nr));
          const rkOk = rk.length === layers.length && rk.every((m, k) => shownNear(m[1], layers[k].phi) && shownNear(m[2], 45 + layers[k].phi / 2) && shownNear(m[3], 45 - layers[k].phi / 2))
            && s1.includes(de ? 'Grenzwinkel nach Rankine' : 'Limit angles by Rankine') && s1.includes('α ≤ 45° + ') && s1.includes('α ≥ −(45° − ');
          // die Fläche selbst: Neigung zum Eintritt hin nie kleiner, kein Abschnitt steiler als 85° oder als die Grenzwinkel
          // (φ der Schicht in halber Höhe des Abschnitts)
          const segs = j.nodes.slice(1).map((q, k) => {
            const p = j.nodes[k];
            const y = (p.y + q.y) / 2;
            const at = sl.geometry.layers.find((l) => y <= l.yTop + 1e-9 && (l.yBottom === null || y > l.yBottom - 1e-9));
            return { a: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI, phi: at ? at.phi : 0 };
          });
          const mono = segs.every((g, k) => k === 0 || g.a >= segs[k - 1].a - 1e-6) && segs.every((g) => Math.abs(g.a) <= 85 + 1e-9
            && g.a <= 45 + g.phi / 2 + 1e-6 && g.a >= -(45 - g.phi / 2) - 1e-6);
          checks.push(check(rkOk && mono, `${tag}: Grenzwinkel nach Rankine für ${layers.length} Schicht(en) (${rk.map((m) => `${m[1]}° → ${m[2]}° / −${m[3]}°`).join('; ')}), Neigung monoton`));
          const nodeRows = (s1.match(/<tr data-free-node="\d+">/g) || []).length;
          const nodesBoxed = /<details class="sol-details gb-sol-nodes-box">[\s\S]*?<tr data-free-node=/.test(s1);
          const se = j.search || {};
          const tested = s1.includes(de ? `Untersucht: ${se.tested} Flächen in der Grobsuche (${se.valid} zulässig), ${se.spencerTested} mit Spencer (${se.spencerValid} mit Lösung).`
            : `Examined: ${se.tested} surfaces in the coarse search (${se.valid} admissible), ${se.spencerTested} with Spencer (${se.spencerValid} with a solution).`);
          checks.push(check(nodeRows === j.nodes.length && nodesBoxed === (mode === 'overview') && tested && se.tested > 0 && se.spencerTested > 0,
            `${tag}: ${nodeRows} Knoten = ${j.nodes.length}, ${mode === 'overview' ? 'zugeklappt' : 'offen'}, untersucht ${se.tested} / ${se.valid}, Spencer ${se.spencerTested} / ${se.spencerValid}`));
          checks.push(check(s1.includes(de ? 'Warum eine freie Gleitfläche?' : 'Why a free slip surface?') === (mode === 'explain') && s1.includes(de ? 'ging aus' : 'developed from') === (mode === 'explain')
            && s1.includes(de ? 'Grobsuche (Janbu vereinfacht, nur zum Vorsortieren)' : 'coarse search (simplified Janbu, only for pre-selection)'),
          `${tag}: „Warum eine freie Gleitfläche?“ und Herkunft der Startfläche nur in Erklärt, Suche grob mit Janbu, fein mit Spencer`));

          // Zugriss: Ort und Tiefe im Text, Grenze nach Rankine, Wasser im Riss mit P_w
          const t1 = texLines(s1).map((l) => l.tex);
          const crm = s1.match(de ? /Zugriss: [^<]*?bei x = (−?[\d.]+) m, z<sub>c<\/sub> = ([\d.]+) m tief/ : /Tension crack: [^<]*?at x = (−?[\d.]+) m, z<sub>c<\/sub> = ([\d.]+) m deep/);
          const pwm = t1.map((x) => x.match(/^P_w = \\tfrac\{1\}\{2\} \\cdot \\gamma_w \\cdot h_w\^2 = .* (=|\\approx) ([\d.]+)\\,\\text\{kN\/m\}$/)).find(Boolean);
          // eine Formel ohne Text darin: Mit Text ist sie am Handy bei grosser Schrift breiter als ihr Kasten, und ab drei
          // Formeln zeigt der zugeklappte Schritt nur die letzte. z_0 nur in einer Schicht und ohne Wasser im Riss
          const rankine = t1.filter((x) => x.startsWith("\\sigma'_v \\cdot K_a - 2 \\cdot") && x.includes('\\sqrt{K_a} \\le 0,\\qquad K_a = \\tan^2(45^\\circ - ') && !x.includes('\\text'));
          const lone = Boolean(ck) && sl.geometry.layers.some((l) => ck.yTop <= l.yTop + 1e-6 && (l.yBottom === null || ck.yBottom >= l.yBottom - 1e-6));
          const z0Line = rankine.length === 1 && rankine[0].includes(',\\qquad z_c \\le z_0 = \\dfrac{2 \\cdot') === (lone && !wet);
          // z_0 dazu mit den Zahlen der Schicht am Riss, nicht kleiner als z_c (Prüfrunde 24.12.2026: Es stand nur die Formel da)
          const limits = t1.filter((x) => x.startsWith('z_0 = '));
          const crackLayer = ck && sl.geometry.layers.find((l) => ck.yTop <= l.yTop + 1e-6 && (l.yBottom === null || ck.yBottom >= l.yBottom - 1e-6));
          const z0Shown = limits.length === 1 ? Number((limits[0].match(/ (?:=|\\approx) ([\d.]+)\\,\\text\{m\}$/) || [])[1]) : NaN;
          const z0Want = crackLayer ? (2 * crackLayer.c) / (crackLayer.gamma * Math.tan((45 - crackLayer.phi / 2) * Math.PI / 180)) : NaN;
          const z0Number = lone && !wet ? limits.length === 1 && shownNear(String(z0Shown), z0Want) && z0Shown >= Number(crm && crm[2]) : !limits.length;
          checks.push(check(ck ? crm && shownNear(signed(crm[1]), ck.x) && shownNear(crm[2], ck.depth) && z0Line && z0Number && (wet ? pwm && shownNear(pwm[2], wet.Pw) : !pwm)
            : !crm && !rankine.length && !pwm && !s1.includes(de ? 'Zugriss' : 'Tension crack'),
          `${tag}: ${ck ? `Zugriss bei x = ${crm ? crm[1] : '?'} m, z_c = ${crm ? crm[2] : '?'} m, Grenze nach Rankine${lone && !wet ? ' mit z_0' : ''}${wet ? `, P_w = ${pwm ? pwm[2] : '?'} kN/m` : ''}` : 'kein Zugriss im Text'}`));

          // Schritt 2: Formel, Lamellentabelle bei der Lösung F und θ, Beispiel-Lamelle
          const t2 = texLines(s2).map((l) => l.tex);
          checks.push(check(t2.some((x) => x.startsWith('R_n = ') && x.includes('P_w \\cdot \\sin\\alpha_n') && x.includes('T_n = ') && x.endsWith('P_w \\cdot \\cos\\alpha_n')) === Boolean(wet),
            `${tag}: ${wet ? 'R_n und T_n der letzten Lamelle mit P_w' : 'keine Formel mit P_w'}`));
          const phiI = design ? '\\varphi_{d,i}' : '\\varphi_i';
          const formula = `Q_i = \\dfrac{R_i / F - T_i}{m_{\\theta,i}},\\qquad m_{\\theta,i} = \\cos(\\alpha_i - \\theta_Q) \\cdot \\left(1 + \\dfrac{\\tan(\\alpha_i - \\theta_Q) \\cdot \\tan${phiI}}{F}\\right)`;
          checks.push(check(t2.includes(formula) && t2.some((t) => t.startsWith(`R_i = ${design ? 'c_{d,i}' : 'c_i'} \\cdot l_i + `) && t.includes('T_i = ')),
            `${tag}: Formeln Q_i mit m_θ, R_i und T_i`));
          const rows = rowsOf(s2, 'data-free-slice');
          const boxed = /<details class="sol-details gb-sol-slices-box">[\s\S]*?<tr data-free-slice=/.test(s2);
          const rowsOk = rows.length === j.slices.length && rows.every((r, k) => {
            const s = j.slices[k];
            const c = r.cells;
            const n = c.length;
            return r.k === s.i && shownNear(signed(c[n - 1]), s.Q) && shownNear(signed(c[n - 2]), s.drive) && shownNear(signed(c[n - 3]), s.resist) && shownNear(c[n - 4], s.den)
              && shownNear(signed(c[1]), s.xM) && shownNear(signed(c[2]), s.yB) && shownNear(c[3], s.b) && shownNear(signed(c[5]), s.alpha);
          });
          const sumRow = (s2.match(/<tr class="sum">([\s\S]*?)<\/tr>/) || [])[1] || '';
          const sumCells = cellsOf(sumRow);
          const units = s2.includes(`${design ? 'F<sub>d</sub>' : 'F'} = ${fixed(j.F, Math.max(4, mid))} ${de ? 'und' : 'and'} θ<sub>Q</sub> = ${minus(fixed(j.theta, 2))}°`);
          checks.push(check(rowsOk && boxed === (mode === 'overview') && !/<tr data-slice=/.test(all) && zeroShown(sumCells[sumCells.length - 1]) && units,
            `${tag}: ${rows.length} Zeilen data-free-slice = ${j.slices.length} (x, y, b, α, m_θ, R, T, Q passen), ΣQ = ${sumCells[sumCells.length - 1]}, mit F und θ der Lösung, ${mode === 'overview' ? 'zugeklappt' : 'offen'}`));
          const ex = j.slices.reduce((b, s) => (!b || s.drive > b.drive ? s : b), null);
          const exHead = s2.includes(de ? `Beispiel: Lamelle ${ex.i} (grösster Antrieb T)` : `Example: slice ${ex.i} (largest driving force T)`);
          const qm = t2.map((t) => t.match(new RegExp(`^Q_\\{${ex.i}\\} = \\\\dfrac\\{(-?[\\d.]+) / ([\\d.]+) - (\\(?-?[\\d.]+\\)?)\\}\\{([\\d.]+)\\} (=|\\\\approx) (-?[\\d.]+)\\\\,\\\\text\\{kN/m\\}$`))).find(Boolean);
          let qOk = false;
          if (qm) {
            const calc = (Number(qm[1]) / Number(qm[2]) - Number(qm[3].replace(/[()]/g, ''))) / Number(qm[4]);
            qOk = shownNear(signed(qm[6]), ex.Q) && shownNear(qm[2], j.F) && shownNear(qm[4], ex.den) && (qm[5] === '=') === (fixed(calc, digitsOf(qm[6])) === fixed(Number(qm[6]), digitsOf(qm[6])));
          }
          const mm = t2.some((t) => t.startsWith(`m_{\\theta,${ex.i}} = \\cos(`));
          checks.push(check(exHead && qOk && mm, `${tag}: Beispiel Lamelle ${ex.i}: Q = ${qm ? `(${qm[1]} / ${qm[2]} − ${qm[3]}) / ${qm[4]} ${qm[5]} ${qm[6]}` : '(fehlt)'} passt zu ${fixed(ex.Q, 4)}`));
          checks.push(check(s2.includes(de ? 'Warum parallele Zwischenkräfte?' : 'Why parallel interslice forces?') === (mode === 'explain'),
            `${tag}: „Warum parallele Zwischenkräfte?“ nur in Erklärt`));

          // Schritt 3: Iteration (nur Prüfung und Erklärt), θ und F, Kontrolle, Zwischenkräfte, Vergleich mit dem Kreis
          const t3 = texLines(s3).map((l) => l.tex);
          const find = (re) => t3.map((t) => t.match(re)).find(Boolean);
          const its = rowsOf(s3, 'data-free-iter');
          const lastIt = its[its.length - 1];
          const itOk = mode === 'overview' ? its.length === 0 && !s3.includes('gb-sol-free-iter')
            : its.length === (j.iterations.length > 12 ? 10 : j.iterations.length) && its[0].cells[1] === minus(fixed(j.iterations[0].theta, 3))
              && s3.includes(de ? 'aus der Suche: Ab θ<sub>Q</sub> = 0' : 'from the search: starting at θ<sub>Q</sub> = 0') === (j.iterations[0].theta !== 0) && !/Start (?:mit|with) θ<sub>Q<\/sub> = -/.test(s3) && s3.includes(de ? 'Bei waagrechten Zwischenkräften' : 'with horizontal interslice forces') === (j.iterations[0].theta === 0)
              && lastIt.k === j.iterations.length - 1 && lastIt.cells[1] === minus(fixed(j.theta, 3)) && shownNear(lastIt.cells[2], j.F) && shownNear(lastIt.cells[3], j.F)
              && s3.includes(de ? `${j.iterations.length - 1} Schritt` : `${j.iterations.length - 1} step`);
          checks.push(check(itOk, `${tag}: Iteration θ | F_f | F_m ${mode === 'overview' ? 'nicht gezeigt' : `mit ${its.length} Zeilen, letzte θ = ${lastIt ? lastIt.cells[1] : '?'}`}`));
          const thm = find(/^\\theta_Q = (-?[\d.]+)\^\\circ$/);
          const Fm = find(new RegExp(`^F_\\{\\\\text\\{Spencer\\}${idx}\\} = F_f = F_m = \\\\underline\\{\\\\underline\\{([\\d.]+)\\}\\}$`));
          const proof = sectionsOf(html.slice(iP))[0] || '';
          const pv = proofValue(proof);
          checks.push(check(thm && thm[1] === fixed(j.theta, 2) && Fm && shownNear(Fm[1], j.F) && digitsOf(Fm[1]) >= mid && (!governs || Fm[1] === pv),
            `${tag}: θ = ${thm ? thm[1] : '?'}°, F_Spencer${idx} = ${Fm ? Fm[1] : '?'}${governs ? ` = F im Nachweis (${pv})` : ''}`));
          const p0 = s3.match(/P<sub>0<\/sub> = \(x<sub>0<\/sub> \| y<sub>0<\/sub>\) = \((−?[\d.]+) \| (−?[\d.]+)\) m/);
          // mit Wasser im Riss: Zusatzglied P_w · (y_Pw − y_n) im Moment
          const pwTerm = wet ? ' + P_w \\cdot (y_{Pw} - y_n)' : '';
          const rm = t3.map((t) => {
            const pre = `\\sum Q_i = `;
            const mid = `\\,\\text{kN/m},\\qquad \\sum Q_i \\cdot a_i${pwTerm} = `;
            const end = '\\,\\text{kNm/m}';
            if (!t.startsWith(pre) || !t.includes(mid) || !t.endsWith(end)) return null;
            const [a, b] = t.slice(pre.length, -end.length).split(mid);
            return /^-?[\d.]+$/.test(a) && /^-?[\d.]+$/.test(b) ? [t, a, b] : null;
          }).find(Boolean);
          const zText = s3.includes(ck ? (de ? 'Am Riss ist S wieder 0' : 'At the crack Z is 0 again') : (de ? 'Am Eintritt ist S wieder 0' : 'At the entry Z is 0 again'));
          const yw = s3.includes(de ? 'auf y<sub>Pw</sub> = ' : 'at y<sub>Pw</sub> = ') === Boolean(wet);
          checks.push(check(p0 && shownNear(signed(p0[1]), j.point.x) && shownNear(signed(p0[2]), j.point.y) && rm && zeroShown(rm[1]) && zeroShown(rm[2]) && zText && yw
            && t3.some((t) => t.startsWith(`\\sum Q_i(F_f, \\theta_Q) = 0,\\qquad \\sum Q_i(F_m, \\theta_Q) \\cdot a_i${pwTerm} = 0`)),
          `${tag}: Bezugspunkt P_0 = (${p0 ? `${p0[1]} | ${p0[2]}` : '?'}), Kontrolle ΣQ = ${rm ? rm[1] : '?'}, ΣQ·a${wet ? ' + P_w·(y_Pw − y_n)' : ''} = ${rm ? rm[2] : '?'}, Z = 0 ${ck ? 'am Riss' : 'am Eintritt'}`));
          const zr = rowsOf(s3, 'data-free-z');
          const zBoxed = /<details class="sol-details gb-sol-forces-box">[\s\S]*?<tr data-free-z=/.test(s3);
          const zOk = zr.length === zs.length && zeroShown(zr[0].cells[2]) && zeroShown(zr[zr.length - 1].cells[2])
            && zr.every((r, k) => r.k === k && shownNear(signed(r.cells[1]), zs[k].x) && shownNear(signed(r.cells[2]), zs[k].Z) && shownNear(signed(r.cells[3]), zs[k].E) && shownNear(signed(r.cells[4]), zs[k].X));
          checks.push(check(zOk && zBoxed === (mode === 'overview') && t3.includes('S_k = S_{k-1} + Q_k,\\qquad S_0 = 0,\\qquad E_k = S_k \\cdot \\cos\\theta_Q,\\qquad X_k = S_k \\cdot \\sin\\theta_Q'.replaceAll('S_', de ? 'S_' : 'Z_')),
            `${tag}: ${zr.length} Zwischenkräfte Z, E, X = ${zs.length}, Z = 0 am Austritt und am Eintritt, ${mode === 'overview' ? 'zugeklappt' : 'offen'}`));
          const cm = find(new RegExp(`^F_\\{\\\\text\\{Spencer\\}${idx}\\} = ([\\d.]+) (<|=|>) ([\\d.]+) = F_\\{\\\\text\\{(?:Kreis|circle)\\}${idx}\\}$`));
          const relWant = governs || j.F < sl.circle.F ? '<' : j.F > sl.circle.F ? '>' : '=';
          const govText = infGov ? (de ? 'Massgebend ist aber die unendlich lange Böschung (Nachweis).' : 'The infinite slope governs, however (check).')
            : governs ? (de ? 'Sie ist massgebend.' : 'it governs.') : (de ? 'Der Kreis bleibt massgebend.' : 'the circle still governs.');
          checks.push(check(cm && cm[2] === relWant && shownNear(cm[1], j.F) && shownNear(cm[3], sl.circle.F) && (relWant === '=' || cm[1] !== cm[3])
            && s3.includes(govText),
          `${tag}: Vergleich ${cm ? `${cm[1]} ${cm[2]} ${cm[3]}` : '(fehlt)'} mit dem Kreis (erwartet ${relWant})`));
          checks.push(check(s3.includes(cohesiveText(de)) === cohesive, `${tag}: Hinweis φ = 0 (slFreeCohesive) ${cohesive ? 'gezeigt' : 'nicht gezeigt'}`));
          const whyBox = s3.includes(de ? 'Bishop, Janbu, Spencer – was ist der Unterschied?' : 'Bishop, Janbu, Spencer – what is the difference?');
          checks.push(check(whyBox === (mode === 'explain') && s3.includes('Spencer (1967)') === (mode === 'explain') && s3.includes(de ? 'Nicht in Kap. 9' : 'Not in chapter 9') === (mode === 'explain')
            && verdictOf(all) === '', `${tag}: „Bishop, Janbu, Spencer – …“ mit Spencer (1967) und „Nicht in Kap. 9“ nur in Erklärt, kein Urteil im Abschnitt`));

          // Nachweis: beide Werte, die massgebende Methode benannt
          const tp = texLines(proof).map((l) => l.tex);
          const vm = tp.map((t) => t.match(/^F_\{(?:\\min|d)\} = F_\{(?:\\text\{([^}]*)\}|(\\infty))(?:,d)?\} = /)).find(Boolean);
          const method = vm ? vm[1] || 'infinite' : null;
          const both = tp.map((t) => t.match(new RegExp(`F_\\{\\\\text\\{(?:Kreis|circle)\\}${idx}\\} = ([\\d.]+),\\\\qquad F_\\{\\\\text\\{Spencer\\}${idx}\\} = ([\\d.]+)$`))).find(Boolean);
          const proofGov = infGov ? (de ? `Massgebend ist die unendlich lange Böschung in Schicht ${ig.nr} (ohne Kohäsion)` : `The infinite slope in layer ${ig.nr} (without cohesion) governs`)
            : governs ? (de ? 'Massgebend ist die freie Gleitfläche nach Spencer.' : 'The free slip surface (Spencer) governs.') : (de ? 'Massgebend ist der Gleitkreis nach Bishop.' : 'The slip circle (Bishop) governs.');
          checks.push(check(both && shownNear(both[1], sl.circle.F) && shownNear(both[2], j.F) && method === (infGov ? 'infinite' : governs ? 'Spencer' : de ? 'Kreis' : 'circle')
            && proof.includes(proofGov)
            && (de ? /freier? Gleitfläche nach Spencer/ : /free slip surface \(Spencer\)/).test(proof) && !/Janbu/.test(proof),
          `${tag}: Nachweis mit F_Kreis = ${both ? both[1] : '?'} und F_Spencer = ${both ? both[2] : '?'}, massgebend ${method}`));
          // eigener Kreis: verglichen mit dem massgebenden F
          if (expect.own && sl.ownCircle && sl.ownCircle.valid) {
            const own = sectionsOf(html).find((s) => OWN_TITLE.test(s)) || '';
            const ot = texLines(own).map((l) => l.tex);
            const om = ot.map((t) => t.match(new RegExp(`^F_\\{\\\\text\\{(?:eigen|own)\\}${idx}\\} = ([\\d.]+) (<|\\\\approx|>) ([\\d.]+) = F_\\{${design ? 'd' : '\\\\min'}\\}$`))).find(Boolean);
            const text = infGov ? (de ? `Die unendlich lange Böschung (Schicht ${ig.nr}) bleibt massgebend` : `The infinite slope (layer ${ig.nr}) remains governing`)
              : governs ? (de ? 'Die freie Gleitfläche nach Spencer (nächster Abschnitt) bleibt massgebend' : 'The free slip surface (Spencer, next section) remains governing')
              : (de ? 'Der Kreis aus der Suche bleibt massgebend' : 'The circle found by the search still governs');
            checks.push(check(om && shownNear(om[3], sl.F) && sl.ownCircle.compare.governs === sl.governs && (sl.ownCircle.compare.lower || own.includes(text)),
              `${tag}: eigener Kreis vergleicht mit dem massgebenden F = ${om ? om[3] : '?'} (${sl.governs})`));
          }
        }
      }
    }
  } catch (error) {
    checks.push(check(false, `${name}: Ausnahme ${error && error.stack ? error.stack : error}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Umschalter an, aber keine zulässige Fläche (sl.free = null): ein Hinweisschritt, massgebend bleibt der Kreis, im
// Nachweis kein F_Spencer. hand = von Hand aus einem echten Ergebnis mit Fläche gebaut
function freeNoneChecks(name, model, sl, hand = false) {
  const checks = [];
  const keep = lang();
  let none = sl;
  if (hand) {
    const F = sl.circle.F;
    none = {
      ...sl, free: null, governs: 'circle', F,
      verdict: { ...sl.verdict, F, ok: F >= sl.verdict.Freq },
      warnings: sl.warnings.filter((w) => !/^sl(FBelow|FdBelow|FreeCohesive)/.test(w.code)).concat([{ code: 'slFreeNone', params: {} }]),
    };
  }
  const tag0 = `${name}${hand ? ' (keine freie Fläche, von Hand)' : ''}`;
  checks.push(check(none.free === null && none.governs === 'circle' && none.warnings.some((w) => w.code === 'slFreeNone'), `${tag0}: sl.free = null, massgebend der Kreis, Warnung slFreeNone`));
  checks.push(...caseChecks(tag0, model, none));
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const de = lng === 'de';
      for (const mode of MODES) {
        const html = slopeSolution(model, none, { mode, decimals: 2 }).html;
        const iF = html.indexOf(FREE_PART);
        const iP = html.indexOf(PROOF_PART);
        const secs = iF >= 0 && iP > iF ? sectionsOf(html.slice(iF, iP)) : [];
        const text = de ? 'Es wurde keine zulässige Gleitfläche gefunden.' : 'no admissible slip surface was found.';
        const proof = sectionsOf(html.slice(iP))[0] || '';
        checks.push(check(secs.length === 1 && titleOf(secs[0]) === (de ? 'Freie Gleitfläche nach Spencer' : 'Free slip surface (Spencer)') && secs[0].includes(text)
          && !/data-free-slice|data-free-node|data-free-iter|data-free-z/.test(html) && proof.includes(text) && !/text\{Spencer\}/.test(proof)
          && proof.includes(de ? 'Massgebend ist der Gleitkreis nach Bishop.' : 'The slip circle (Bishop) governs.'),
        `${tag0} [${lng}, ${mode}]: keine freie Fläche – ein Hinweisschritt, im Nachweis der Kreis und kein F_Spencer`));
      }
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Umschalter aus: freeSurface false und ohne Feld – gleiche Rechnung (kein sl.free) und kein Wort zu Spencer im
// Lösungsweg
function freeOffChecks(core, models) {
  const checks = [];
  const keep = lang();
  try {
    for (const { name, model } of models) {
      const off = sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), freeSurface: false } });
      const without = clone(off);
      delete without.slope.freeSurface;
      const a = core.computeSlope(off);
      const b = core.computeSlope(without);
      let same = JSON.stringify(a) === JSON.stringify(b) && !('free' in a) && a.governs !== 'free';
      let quiet = true;
      for (const lng of LANGS) {
        setLanguage(lng, { store: false });
        for (const [mode, decimals] of CHAR_STAGES) {
          const ha = slopeSolution(off, a, { mode, decimals }).html;
          if (ha !== slopeSolution(without, b, { mode, decimals }).html) same = false;
          if (/Spencer|Janbu|slopeFree|data-free/.test(ha)) quiet = false;
        }
      }
      checks.push(check(same && quiet, `${name}: freeSurface false und ohne Feld – gleiche Rechnung und gleicher Lösungsweg, kein Wort zu Spencer`));
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Lesertest und Textprüfung vom 24.12.2026: ein Zeichen je Grösse, Herkunft der Zahlen in jeder Stufe
function readingGroup(core) {
  const checks = [];
  const keep = lang();
  const show = (id, mode, lng = 'de', change = null) => {
    setLanguage(lng, { store: false });
    const base = exampleModel(id);
    const model = change ? sanitizeModel({ ...clone(base), slope: { ...clone(base.slope), ...change } }) : base;
    return slopeSolution(model, core.computeSlope(model), { mode, decimals: 2 }).html;
  };
  const texs = (html) => texLines(html).map((l) => l.tex);
  try {
    for (const mode of ['exam', 'explain']) {
      const lehm = show('boeschung-lehm', mode);
      const t = texs(lehm);
      checks.push(check(t.some((x) => /^F_c = F_\{\\text\{tr\}\} \+/.test(x)) && lehm.includes('kein Wasser am Hang: Der Reibungsanteil ist darum F<sub>tr</sub>') && !/F trocken/.test(lehm), `${mode}: F_c = F_tr + … statt eines F ohne Index`));
      checks.push(check(t.some((x) => /^x_\{\\text\{Krone\}\} = \\dfrac\{H\}\{\\tan\\theta\} - L/.test(x)) && !t.some((x) => /Austritt/.test(x)), `${mode}: x_Krone = H / tan θ − L gerechnet; „Austritt“ nur beim Gleitkreis`));
      const w = t.find((x) => /^W_\{\d+\} = /.test(x)) || '';
      const nums = (w.match(/\d+\.?\d*/g) || []).map(Number);
      checks.push(check(nums.length === 5 && Math.abs(nums[1] * nums[2] * nums[3] - nums[4]) <= 0.01 && t.some((x) => /^W_i \\approx b_i/.test(x)) && lehm.includes('Höhe der Lamelle in ihrer Mitte x<sub>i</sub>, vom Gelände bis zum Kreis'), `${mode}: Gewicht der Beispiel-Lamelle nachrechenbar („${w}“)`));
      checks.push(check(t.some((x) => /^\\alpha_\{\d+\} = \\arcsin\\dfrac\{x_\{\d+\} - x_M\}\{R\} = /.test(x)), `${mode}: Neigung der Beispiel-Lamelle mit Zahlen`));
      checks.push(check(/m<sub>α<\/sub> mit F = [\d.]+ aus dem nächsten Schritt/.test(lehm), `${mode}: m_α nennt, woher F kommt`));
      const wet = texs(show('boeschung-hangwasser', mode));
      checks.push(check(wet.some((x) => /^F_h = /.test(x)) && !wet.some((x) => /F_m(?!in)|F_\{m[,}\d]/.test(x)), `${mode}: Hangwasser im Überschlag heisst F_h, F_m ist nur das F der Momente nach Spencer`));
      const free = show('boeschung-weiche-schicht', mode);
      const freePart = free.slice(free.indexOf('Lamellen nach Spencer'), free.indexOf('Kräfte- und Momentengleichgewicht'));
      checks.push(check(freePart.length > 500 && !texs(freePart).some((x) => /\\theta(?!_Q|,)/.test(x)) && texs(free).some((x) => x.startsWith('S_k = S_{k-1} + Q_k')) && !texs(free).some((x) => /Z_k/.test(x)), `${mode}: Neigung der Zwischenkräfte θ_Q, Zwischenkraft S_k`));
      const en = show('boeschung-lehm', mode, 'en');
      checks.push(check(texs(en).some((x) => /^x_\{\\text\{crest\}\}/.test(x)) && en.includes('from the next step') && en.includes('height at the middle'), `${mode}: dasselbe auf Englisch`));
    }
    // Änderungsprüfung vom 24.12.2026: P, U und α der Beispiel-Lamelle gehen aus den gezeigten Zahlen auf, auch bei schmalen
    // Lamellen und kleinen Kreisen (vorher 15 · 0.25 ≈ 3.70, und α wich um 0.6° ab)
    const thin = { ...clone(exampleModel('boeschung-lehm')), layers: [[0.3, 19.5, 32, 8], [0.5, 18.5, 16, 3], [10, 21, 34, 20]].map(([h, gamma, phi, c], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })) };
    const wetLoad = exampleModel('boeschung-gws-auflast');
    const narrow = { ...clone(wetLoad), q: 15, slope: { ...clone(wetLoad.slope), qDist: 0.5, qWidth: 0.6 } };
    const val = (x) => Number(String(x).replace(/[()\s]/g, ''));
    for (const [name, raw] of [['Beispiel mit Wasser und Auflast', wetLoad], ['schmale Auflast', narrow], ['dünne Schichten', thin]]) {
      setLanguage('de', { store: false });
      const model = sanitizeModel(clone(raw));
      const list = texs(slopeSolution(model, core.computeSlope(model), { mode: 'exam', decimals: 2 }).html);
      let seen = 0;
      const bad = [];
      for (const x of list) {
        const prod = x.match(/^([PU])_\{\d+\} = .*? = ([\d.]+) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/);
        if (prod) { seen++; if (Math.abs(val(prod[2]) * val(prod[3]) - val(prod[4])) > 0.0005 * val(prod[2]) + 0.005 * val(prod[3]) + 0.0051) bad.push(x); }
        const arc = x.match(/^\\alpha_\{\d+\} = .*\\dfrac\{(-?[\d.]+) - (\(?-?[\d.]+\)?)\}\{([\d.]+)\} (?:=|\\approx) (-?[\d.]+)\^/);
        if (arc) { seen++; if (Math.abs((Math.asin((val(arc[1]) - val(arc[2])) / val(arc[3])) * 180) / Math.PI - val(arc[4])) > 0.0505) bad.push(x); }
      }
      checks.push(check(seen >= (name === 'dünne Schichten' ? 1 : 2) && !bad.length, `${name}: P, U und α der Lamelle von Hand nachrechenbar (${seen} Zeilen)${bad.length ? `: ${bad[0]}` : ''}`));
    }
    const lines = [show('boeschung-lehm', 'explain'), show('boeschung-weiche-schicht', 'explain'), show('boeschung-hangwasser', 'explain')].join(' ');
    checks.push(check(!/zu tief|gesuchte[nr]? Kreis|Starrkörper/.test(lines.replace(/<[^>]+>/g, '')), 'Wortlaut: „zu klein“ statt „zu tief“, „Kreis aus der Suche“, „ebene Gleitfuge“'));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsweg Böschung – ein Zeichen je Grösse, Herkunft der Zahlen', checks };
}

// Prüfrunde 3 (26.12.2026): In „Prüfung“ (ohne graue Notizen und zugeklappte Teile) ist jedes Zeichen erklärt, und jede Zahl lässt
// sich aus gezeigten Zahlen nachrechnen. Eigene Böschungen mit frei gewählten Zahlen; jeder Fall war vorher rot.
function traceGroup(core) {
  const checks = [];
  const keep = lang();
  const num = (x) => Number(String(x).replace(/−/g, '-').replace(/[()\s]/g, ''));
  const tan = (deg) => Math.tan((deg * Math.PI) / 180);
  const cos = (deg) => Math.cos((deg * Math.PI) / 180);
  const sin = (deg) => Math.sin((deg * Math.PI) / 180);
  const solve = (o, layers, slope, opts = {}) => {
    setLanguage(opts.lang || 'de', { store: false });
    const model = bermModel(o, layers.map((l, i) => bermLayer(i, ...l)), slope);
    const sl = core.computeSlope(model);
    const html = slopeSolution(model, sl, { mode: 'exam', decimals: 2, ...opts }).html;
    // was in „Prüfung“ zu lesen ist
    const seen = html.replace(/<details class="sol-details[\s\S]*?<\/details>/g, '').replace(/<p class="sol-note">[\s\S]*?<\/p>/g, '');
    return { sl, html, seen, text: seen.replace(/<sub>/g, '_').replace(/<[^>]+>/g, ''), tex: texLines(seen).map((l) => l.tex) };
  };
  const cellsOf = (html, cls) => {
    const t = html.match(new RegExp(`<table class="sol-table ${cls}[\\s\\S]*?</table>`));
    if (!t) return null;
    const rows = [...t[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').trim()));
    return { head: rows[0], rows: rows.slice(1) };
  };
  try {
    // ---- Zeichen, die nur in grauen Notizen erklärt waren
    const wet = solve({ H: 6.5, q: 8, gws: 2.5 }, [[3, 19, 26, 6], [12, 20, 29, 9]], { angle: 37, qDist: 0.5, water: 'level', freeSurface: true });
    const need = ['z ist die Höhe, mit der die Schicht', 'F_φ ist der Anteil der Reibung', 'Gültig ist ein Kreis, wenn', 'h_w,i ist die lotrechte Wasserhöhe', 'a_i ist der Hebelarm von Q_i', 'V_i ist die Last des Keils senkrecht über dem Abschnitt i'];
    const lack = need.filter((t) => !wet.text.includes(t));
    checks.push(check(wet.sl.free && wet.sl.free.ok !== false && !lack.length, `„Prüfung“ erklärt z, F_φ, b_min, h_w, a_i und V_i${lack.length ? ` – fehlt: ${lack.join(' | ')}` : ''}`));

    // ---- Keil: V_i je Abschnitt geht mit den gezeigten Zahlen auf
    const parts = cellsOf(wet.html, 'gb-sol-wedge-parts');
    const vLines = wet.tex.filter((t) => /^V_\{?\d\}? = /.test(t));
    checks.push(check(parts && vLines.length === parts.rows.length, `Keil: ${vLines.length} Zeilen V_i mit Zahlen für ${parts ? parts.rows.length : 0} Abschnitte`));

    // ---- Lamellen: x_i steht in der Tabelle, sin α_i = (x_i − x_M)/R geht damit auf
    const slices = cellsOf(wet.html, 'gb-sol-slices');
    const c = wet.sl.circle;
    const xi = slices ? slices.head.indexOf('x') : -1;
    const ai = slices ? slices.head.findIndex((h) => h.startsWith('α')) : -1;
    const off = xi < 0 ? [] : slices.rows.filter((r) => /^\d+$/.test(r[0]) && Math.abs(sin(num(r[ai])) - (num(r[xi]) - c.center.x) / c.R) > 0.0015);
    checks.push(check(xi > 0 && !off.length, `Lamellentabelle mit x_i: sin α_i = (x_i − x_M) / R${xi < 0 ? ' – Spalte x fehlt' : off.length ? ` – ${off.length} Zeilen daneben` : ''}`));

    // ---- Zugriss: z_0 mit der Auflast darüber, und z_c nie tiefer als die gezeigte Grenze
    const crack = solve({ H: 5.5, q: 14 }, [[9, 18.5, 24, 9], [6, 20, 30, 5]], { angle: 48, qDist: 0, freeSurface: true });
    const cr = crack.sl.free && crack.sl.free.crack;
    const z0 = crack.tex.map((t) => t.match(/^z_0 = \\dfrac\{2 \\cdot ([\d.]+)\}\{([\d.]+) \\cdot \\tan\(45\^\\circ - ([\d.]+)\^\\circ\/2\)\} - \\dfrac\{([\d.]+)\}\{([\d.]+)\} (?:=|\\approx) (-?[\d.]+)/)).find(Boolean);
    const z0own = z0 ? (2 * z0[1]) / (z0[2] * tan(45 - z0[3] / 2)) - z0[4] / z0[5] : NaN;
    checks.push(check(cr && z0 && Math.abs(z0own - num(z0[6])) <= 0.0051 && num(z0[6]) >= cr.depth - 0.0051, `Zugriss unter Auflast: z_0 = 2c/(γ·tan(45° − φ/2)) − q/γ = ${z0 ? z0[6] : '–'} m ≥ z_c = ${cr ? fixed(cr.depth, 2) : '–'} m`));

    // ---- Wasser im Riss: σ′_v am Rissgrund steht mit Zahlen da
    const wetCrack = solve({ H: 9, gws: 1.2 }, [[18, 20, 28, 16]], { angle: 47, water: 'parallel', freeSurface: true });
    const wc = wetCrack.sl.free && wetCrack.sl.free.crack;
    const sig = wetCrack.tex.map((t) => t.match(/^\\sigma(?:'|&#39;)_v = ([\d.]+) \\cdot ([\d.]+) - ([\d.]+) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/)).find(Boolean);
    checks.push(check(wc && wc.water > 0 && sig && Math.abs(sig[1] * sig[2] - sig[3] * sig[4] - sig[5]) <= 0.16 && /ist die lotrechte Spannung am Rissgrund/.test(wetCrack.text), `Wasser im Riss (h_w = ${wc ? fixed(wc.water, 2) : '–'} m): σ′_v am Rissgrund mit Zahlen`));

    // ---- Spencer: F mit so vielen Stellen, dass Q der Beispiel-Lamelle aufgeht
    const q = wet.tex.map((t) => t.match(/^Q_\{\d+\} = \\dfrac\{(-?[\d.]+) \/ ([\d.]+) - (-?[\d.]+)\}\{([\d.]+)\} (?:=|\\approx) (-?[\d.]+)/)).find(Boolean);
    checks.push(check(q && (q[2].split('.')[1] || '').length >= 4 && Math.abs((q[1] / q[2] - q[3]) / q[4] - q[5]) <= 0.02, `Spencer: Q aus gezeigtem R, F (${q ? q[2] : '–'}), T und m_θ`));

    // ---- Keil am Rand θ → β: Grenzwert mit Wasser und mit zwei Schichten, von Hand nachgerechnet
    const seep = solve({ H: 4.5, gws: 0 }, [[11, 19.5, 33, 0]], { angle: 21, water: 'parallel' });
    const byHand = (1 - 10 / (19.5 * cos(21) ** 2)) * (tan(33) / tan(21));
    checks.push(check(seep.sl.wedge.atLimit && Math.abs(seep.sl.wedge.F - byHand) < 1e-3 && seep.tex.some((t) => t.includes('\\lim_{\\theta \\to \\beta}') && t.includes('\\cos^2 21^\\circ') && t.includes(fixed(byHand, 2))) && !seep.html.includes('Wert der unendlich langen Böschung (F'),
      `Keil am Rand mit Wasser: (1 − γ_w/(γ·cos²β))·tan φ/tan β = ${fixed(byHand, 3)} (F∞ = ${fixed(seep.sl.infinite.governing.F, 3)})`));
    const two = solve({ H: 5, q: 6 }, [[2, 18.5, 37, 0], [9, 20.5, 31, 0]], { angle: 29, qDist: 0 });
    const lim = cellsOf(two.html, 'gb-sol-wedge-limit');
    const g = [2 * 6 * 5, 18.5 * (25 - 9), 20.5 * 9];
    const fi = [37, 37, 31].map((p) => tan(p) / tan(29));
    const mean = g.reduce((t, x, i) => t + x * fi[i], 0) / g.reduce((t, x) => t + x, 0);
    checks.push(check(two.sl.wedge.atLimit && Math.abs(two.sl.wedge.F - mean) < 2e-3 && lim && lim.rows.length === 3 && lim.rows.every((r, i) => Math.abs(num(r[5]) - g[i]) <= 0.0051 && Math.abs(num(r[6]) - fi[i]) <= 0.00051),
      `Keil am Rand durch zwei Schichten: ΣgF/Σg = ${fixed(mean, 3)}, je Abschnitt gezeigt`));

    // ---- Abhilfe nennt nur, was am massgebenden Gleitkörper wirkt
    const far = solve({ H: 6, q: 10, gws: 15 }, [[14, 19, 24, 5]], { angle: 45, qDist: 25, water: 'level' });
    const help = (r) => (r.text.match(/Abhilfe: [^.]*\./) || [''])[0];
    checks.push(check(!far.sl.verdict.ok && help(far) && !/Auflast|Wasser/.test(help(far)), `Auflast neben und Wasser unter dem Gleitkörper: ${help(far)}`));
    const near = solve({ H: 6, q: 10, gws: 2 }, [[14, 19, 24, 5]], { angle: 45, qDist: 0, water: 'level' });
    checks.push(check(!near.sl.verdict.ok && /Auflast/.test(help(near)) && /Wasser/.test(help(near)), `Auflast und Wasser im Gleitkörper: ${help(near)}`));

    // ---- F gegen 0: F im Nenner von m_α nicht als 0.00, Satz dazu; und γ = γ_w: nicht „φ = 0“
    const zero = solve({ H: 4, gws: 0 }, [[9, 19, 31, 0]], { angle: 62, water: 'parallel' });
    checks.push(check(zero.sl.circle.F < 1e-4 && zero.text.includes('F ist hier praktisch 0') && !zero.tex.some((t) => /m_\{\\alpha.*\}\{0\.0*\}/.test(t)), `F → 0 (${zero.sl.circle.F.toExponential(1)}): keine Teilung durch 0.00, Grund genannt`));
    const float = solve({ H: 4, gws: 0 }, [[9, 10, 31, 0]], { angle: 25, water: 'level' });
    checks.push(check(!float.text.includes('φ = 0 und c = 0') && float.text.includes('trägt hier das ganze Gewicht'), 'γ = γ_w unter Wasser: Der Wasserdruck trägt das Gewicht, nicht „φ = 0 und c = 0“'));

    // ---- ebene Fuge kleiner als der Kreis: Hinweis auch in „Prüfung“
    const low = solve({ H: 0.5 }, [[8, 18, 29, 1]], { angle: 80 });
    // unter F_erf bei erfülltem Urteil die Warnung mit Zahlen (Entscheid vom 26.12.2026), sonst nur der Satz; nie beides
    const [hint, alarm] = [/Die ebene Gleitfuge gibt hier ein kleineres F/g, /Die ebene Gleitfuge liegt unter der Grenze: F_Keil = 1\.02 &lt; F_erf = 1\.30/g];
    const times = (t, re) => (t.match(re) || []).length;
    checks.push(check(low.sl.wedge.F < low.sl.F && times(low.html.replace(/<sub>/g, '_').replace(/<\/sub>/g, ''), alarm) === 1 && times(low.text, hint) === 0, `Ebene Fuge ${fixed(low.sl.wedge.F, 2)} < F_erf ≤ ${fixed(low.sl.F, 2)}: Warnung in „Prüfung“, einmal`));
    const strong = solve({ H: 0.5 }, [[8, 18, 29, 2.5]], { angle: 80 });
    checks.push(check(strong.sl.wedge.F < strong.sl.F && strong.sl.wedge.F >= 1.3 && times(strong.text, hint) === 1 && !strong.text.includes('liegt unter der Grenze'), `Ebene Fuge ${fixed(strong.sl.wedge.F, 2)} über F_erf: nur der Satz`));
    const weak = solve({ H: 0.5, q: 0 }, [[8, 18, 29, 1]], { angle: 80, Freq: 2 });
    checks.push(check(!weak.sl.verdict.ok && weak.sl.wedge.F < weak.sl.F && times(weak.text, hint) === 1 && !weak.text.includes('liegt unter der Grenze'), `Urteil nicht erfüllt (${fixed(weak.sl.F, 2)}): nur der Satz`));
    // Karte, Kopfzeile und Lösungsweg sagen dasselbe
    const head = (r, m) => statusOf(m, { slope: r.sl }, { slope: true });
    const lowModel = bermModel({ H: 0.5 }, [bermLayer(0, 8, 18, 29, 1)], { angle: 80 });
    const [cardLow, cardStrong] = [slopeHtml(low.sl, { decimals: 2 }), slopeHtml(strong.sl, { decimals: 2 })];
    // Entscheid vom 26.12.2026 (Alles einbauen): neben der gelben Warnung trägt das Urteil kein ✓ – in Karte und Lösungsweg
    checks.push(check(/gb-verdict is-warn">F<sub>Keil<\/sub> = 1\.02 &lt; F<sub>erf<\/sub> = 1\.30/.test(cardLow) && /gb-verdict is-warn">F<sub>min<\/sub> = [\d.]+ ≥ 1\.30 = F<sub>erf<\/sub><\/p>/.test(cardLow) && !/is-ok/.test(cardLow)
      && !cardStrong.includes('is-warn') && /gb-verdict is-ok">F<sub>min<\/sub> = [\d.]+ ≥ 1\.30 = F<sub>erf<\/sub> ✓/.test(cardStrong) && head(low, lowModel).level === 'warn', 'Ebene Fuge unter F_erf: gelbe Zeile in der Karte, Kopfzeile gelb, Urteil ohne ✓'));
    const lowWays = [false, true].flatMap((freeSurface) => ['char', 'sia267'].map((method) => solve({ H: 0.5 }, [[8, 18, 29, 1]], { angle: 80, freeSurface, method })));
    const proof = (r) => r.tex.filter((t) => /^F_\{?(?:\\min|d)\}? = F_/.test(t));
    checks.push(check(lowWays.every((r) => proof(r).length === 1 && proof(r)[0].includes('\\checkmark') === !r.sl.verdict.open && /standsicher\.|ist erfüllt\./.test(r.text) === !r.sl.verdict.open
      && (r.sl.verdict.open === true) === r.sl.warnings.some((x) => x.code === 'slWedgeLower')) && lowWays.filter((r) => r.sl.verdict.open).length >= 2 && proof(strong)[0].includes('\\checkmark'),
    `Lösungsweg: ohne ✓ und ohne „standsicher“, wenn die ebene Fuge unter der Grenze liegt (${lowWays.filter((r) => r.sl.verdict.open).length} von 4 Fällen)`));

    // ---- Berme: steilster Teil im Trockenen, Wasser nur im flacheren Teil
    const bench = solve({ H: 7, gws: 4.5 }, [[14, 20, 36, 0]], { angle: 15, water: 'level', berms: [{ z: 3.5, b: 3, angle: 25 }] });
    const [b1, b2] = [0.5 * tan(36) / tan(15), tan(36) / tan(25)];
    checks.push(check(bench.tex.some((t) => t.startsWith('F_{w,\\text{T1}} = ') && t.endsWith(fixed(b1, 2))) && bench.tex.some((t) => t.startsWith('F_{\\text{tr},\\text{T2}} = ') && t.endsWith(fixed(b2, 2)))
      && bench.text.includes('Der Spiegel liegt höher als 0.00 m: Es zählt F_w.') && bench.text.includes('Der Spiegel liegt nicht höher als 3.50 m: trocken, es zählt F_tr.')
      && bench.tex.some((t) => t.startsWith('F_{\\infty} = F_{w,\\text{T1}} = ') && t.includes(fixed(b1, 2))) && bench.text.includes('Massgebend ist der Teil mit dem kleinsten F: Teil 1 (Strömung parallel zum Hang).'),
    `Berme: unten nass ${fixed(b1, 2)}, oben trocken ${fixed(b2, 2)}, massgebend Teil 1`));
    checks.push(check(slopeHtml(bench.sl, { decimals: 2 }).includes('(Schicht 1, Teil 1, Strömung parallel zum Hang)'), 'Berme: Karte nennt denselben Teil'));
    const bench2 = solve({ H: 7, gws: 8 }, [[14, 20, 36, 0]], { angle: 15, water: 'level', berms: [{ z: 3.5, b: 3, angle: 25 }] });
    const head2 = statusOf(bermModel({ H: 7, gws: 8 }, [bermLayer(0, 14, 20, 36, 0)], { angle: 15, water: 'level', berms: [{ z: 3.5, b: 3, angle: 25 }] }), { slope: bench2.sl }, { slope: true }).html;
    checks.push(check(bench2.sl.governs === 'infinite' && head2.includes('Unendlich lange Böschung, Schicht 1, Teil 2') && bench2.text.includes('Massgebend ist die unendlich lange Böschung in Schicht 1, Teil 2 (ohne Kohäsion)')
      && slopeHtml(bench2.sl, { decimals: 2 }).includes('(Schicht 1, Teil 2, '), 'Berme ohne Wasser am Hang – Kopfzeile, Karte und Nachweis nennen Teil 2'));
    // gleiche Teile stehen zusammen, ohne Teilnummer beim Ergebnis; Englisch ohne deutsche Reste
    const even = solve({ H: 6 }, [[14, 20, 36, 0]], { angle: 30, berms: [{ z: 3, b: 2, angle: null }] });
    checks.push(check(even.text.includes('Teile 1 und 2, Boden von 0.00 bis 3.00 und 3.00 bis 6.00 m über dem Fuss: β = β_1 = 30°') && even.tex.filter((t) => t.startsWith('F_{\\text{tr}} = ') && t.endsWith(fixed(tan(36) / tan(30), 2))).length === 1 && !/\(Schicht 1, Teil/.test(slopeHtml(even.sl, { decimals: 2 })), 'Berme, beide Teile gleich: eine Zeile, keine Teilnummer in der Karte'));
    const benchEn = solve({ H: 7, gws: 4.5 }, [[4, 20, 36, 0], [9, 19, 31, 3]], { angle: 15, water: 'level', berms: [{ z: 3.5, b: 3, angle: 25 }] }, { lang: 'en' });
    checks.push(check(/Part 1, soil from 0\.00 to 3\.00 m above the toe: /.test(benchEn.text) && benchEn.html.replace(/<[^>]+>/g, '').includes('bottom 7.00 − 4.00 = 3.00 m above the toe') && !/[äöü]|Teil|Spiegel/.test(benchEn.text), 'Berme auf Englisch, ohne deutsche Reste'));

    // ---- Bemessungswerte: F_tr,d auch im Satz; Hinweis zu flachen Kreisen mit Wasser
    const sia = solve({ H: 5 }, [[11, 19, 32, 0]], { angle: 26, method: 'sia267' });
    checks.push(check(/Darum zählt F_tr,d/.test(sia.text), 'SIA 267: „Darum zählt F_tr,d“'));
    const w = seep.sl.warnings.concat(solve({ H: 5, gws: 1 }, [[11, 20, 32, 0]], { angle: 24, water: 'level' }).sl.warnings).filter((x) => x.code === 'slShallowC0');
    checks.push(check(w.length === 2 && w[1].params.wet === true && seep.text.includes('Mit Wasser liegen sie darunter'), 'c = 0 mit Wasser: Flache Kreise liegen unter F∞, Hinweis und Lösungsweg sagen es'));
    const en = solve({ H: 4.5, gws: 0 }, [[11, 19.5, 33, 0]], { angle: 21, water: 'parallel' }, { lang: 'en' });
    checks.push(check(en.text.includes('The minimum lies at the limit θ → β.') && en.text.includes('F in water is therefore smaller here') && !/[äöü]/.test(en.text), 'Keil am Rand auf Englisch, ohne deutsche Reste'));
    // ---- Gegenprüfung: Sätze, die nicht in jedem Fall stimmten
    const half = solve({ H: 5.5, gws: 2.5 }, [[11, 20, 34, 0]], { angle: 27, water: 'level' });
    checks.push(check(half.sl.wedge.atLimit && half.sl.wedge.F > half.sl.infinite.governing.F && half.text.includes('Bei gleichem β ist F im Wasser hier darum kleiner als F_w') && !/F_Keil mit Wasser kleiner/.test(half.text),
      `Keil am Rand ${fixed(half.sl.wedge.F, 2)} > F∞ ${fixed(half.sl.infinite.governing.F, 2)}: Verglichen wird F im Wasser, nicht F_Keil`));
    const deep = solve({ H: 5.5, gws: 2.2 }, [[11, 20, 34, 0]], { angle: 27, water: 'parallel' });
    checks.push(check(deep.sl.circle.F > deep.sl.infinite.governing.F && !deep.text.includes('Mit Wasser liegen sie darunter') && /das Wasser liegt erst d = 2\.20? m unter dem Gelände/.test(deep.text),
      `Hangwasser erst ${fixed(2.2, 1)} m tief: Flache Kreise gehen gegen den trockenen Wert (F_Kreis ${fixed(deep.sl.circle.F, 2)}, F∞ ${fixed(deep.sl.infinite.governing.F, 2)})`));
    checks.push(check(/ganz entwässern/.test(help(deep)) && !/absenken/.test(help(deep)), `F∞ mit Hangwasser hängt nicht von d ab: ${help(deep)}`));
    const near0 = solve({ H: 5.5, gws: 0.02 }, [[11, 20, 34, 0]], { angle: 23, water: 'parallel' });
    const near0W = near0.sl.warnings.find((x) => x.code === 'slShallowC0');
    checks.push(check(near0.sl.governs === 'circle' && near0.sl.circle.F < near0.sl.infinite.governing.F && near0.text.includes('Reicht ein Kreis ins Wasser, kann sein F auch unter F∞ liegen')
      && near0W && /d = 0\.02 m.*unter F∞ liegen/.test(message(near0W)), `Hangwasser ${fixed(0.02, 2)} m tief: F_Kreis ${fixed(near0.sl.circle.F, 2)} < F∞ ${fixed(near0.sl.infinite.governing.F, 2)}, Lösungsweg und Meldung sagen, warum`));
    checks.push(check(/ganz entwässern/.test(help(near0)) && !/absenken/.test(help(near0)), `Kreis massgebend, F∞ mit Hangwasser auch unter F_erf: ${help(near0)}`));
    const top = solve({ H: 6, gws: 0.7 }, [[0.6, 20, 21, 0], [12, 22, 41, 0]], { angle: 23, water: 'parallel' });
    checks.push(check(top.sl.governs === 'infinite' && !/Überschlag rechnet mit Wasser/.test(top.text), 'Trockene Deckschicht massgebend: nicht „der Überschlag rechnet mit Wasser“'));
    const same = solve({ H: 6.5 }, [[13, 20, 36, 0]], { angle: 31 });
    checks.push(check(same.sl.wedge.F < same.sl.circle.F && fixed(same.sl.wedge.F, 2) === fixed(same.sl.circle.F, 2) && !same.text.includes('Die ebene Gleitfuge gibt hier ein kleineres F'), `Ebene Fuge und Kreis zeigen beide ${fixed(same.sl.circle.F, 2)}: kein „kleineres F“`));
    const skin = solve({ H: 3.2, gws: 0 }, [[0.4, 19, 31, 0], [9, 20, 33, 6]], { angle: 29, water: 'parallel' });
    const weight = skin.tex.map((t) => t.match(/^W_\{\d+\} = ([\d.]+) \\cdot ([\d.]+) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/)).find(Boolean);
    checks.push(check(weight && num(weight[4]) > 0 && Math.abs((weight[1] * weight[2] * weight[3]) / num(weight[4]) - 1) < 0.03, `Sehr dünner Gleitkörper: W = ${weight ? weight.slice(1, 4).join(' · ') : '–'} geht auf ${weight ? weight[4] : '–'} auf`));
    const hold = solve({ H: 6, q: 38, gws: 0 }, [[12, 19, 30, 0.2]], { angle: 54, qDist: 0, water: 'parallel' });
    checks.push(check(!hold.sl.verdict.ok && help(hold) && !/Auflast/.test(help(hold)), `Viel Wasser, kaum Kohäsion: Ohne Auflast wäre F nicht höher – ${help(hold)}`));
    const swim = solve({ H: 4, q: 5, gws: 0 }, [[9, 10, 32, 0]], { angle: 24, qDist: 0, water: 'level' });
    const swimRows = cellsOf(swim.html, 'gb-sol-wedge-limit');
    checks.push(check(swim.sl.wedge.F > 0.001 && swimRows && swimRows.rows.length === 2 && num(swimRows.rows[1][6]) < 0, `γ = γ_w mit Auflast: Mittel mit Zahlen (${swimRows ? swimRows.rows.map((r) => r[6]).join(', ') : '–'})`));
    const lost = solve({ H: 9, gws: 4 }, [[2.5, 18.5, 32, 0], [2.6, 18, 38, 0], [30, 15.5, 31, 0]], { angle: 38, water: 'level' });
    const lostRows = cellsOf(lost.html, 'gb-sol-wedge-limit');
    checks.push(check(lostRows && num(lostRows.rows[lostRows.rows.length - 1][6]) === 0 && lost.text.includes('Schicht 3: Der Wasserdruck trägt mehr als die Last'), `Schicht ganz vom Wasser getragen: Tabelle mit F = 0 und Satz${lostRows ? '' : ' – Tabelle fehlt'}`));
    const mixed = solve({ H: 5.2, q: 18, gws: 0 }, [[2, 18, 31, 0], [20, 18, 27, 0]], { angle: 45, qDist: 0, water: 'level' });
    const mixedRows = cellsOf(mixed.html, 'gb-sol-wedge-limit');
    checks.push(check(mixedRows && mixedRows.rows.some((r) => num(r[6]) < 0) && mixed.text.includes('Es zählt jede Schicht als Ganzes, die oberste mit der Auflast'), 'Neben F = 0 zählt ein Abschnitt negativ: Der Satz sagt, warum'));
    checks.push(check(!top.sl.verdict.ok && /ganz entwässern/.test(help(top)), `Trockene Deckschicht massgebend, F_w der Schicht darunter auch unter F_erf: ${help(top)}`));
    const siaCrack = solve({ H: 7, gws: 0 }, [[2, 19, 26, 8], [10, 21, 12, 10]], { angle: 16, water: 'parallel', method: 'sia267', freeSurface: true });
    const limitEq = siaCrack.tex.map((t) => t.match(/(?:\\le|\\approx) 2 \\cdot ([\d.]+) (=|\\approx) ([\d.]+)/)).find(Boolean);
    checks.push(check(limitEq && (Math.abs(2 * num(limitEq[1]) - num(limitEq[3])) < 1e-9 ? limitEq[2] === '=' : limitEq[2] === '\\approx'), `Rissgrund mit c_d: 2 · ${limitEq ? `${limitEq[1]} ${limitEq[2]} ${limitEq[3]}` : '–'}`));
    const exactD = solve({ H: 5.5, gws: 0.125 }, [[11, 20, 34, 0]], { angle: 23, water: 'parallel' }).sl.warnings.find((x) => x.code === 'slShallowC0');
    checks.push(check(exactD && message(exactD).includes('d = 0.125 m'), 'Meldung zu flachen Kreisen: d wie eingegeben (0.125 m)'));
    const none = solve({ H: 5, gws: 0 }, [[12, 18.5, 34, 0]], { angle: 46, water: 'level' });
    checks.push(check(!none.sl.wedge.atLimit && none.sl.wedge.F < 1e-6 && none.text.includes('Der Wasserdruck trägt den Anteil der Last senkrecht zur Fuge ganz'), 'Ebene Fuge mit F = 0: Grund genannt'));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsweg Böschung – jede Zahl nachrechenbar, jedes Zeichen erklärt (26.12.2026)', checks };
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
  groups.push(readingGroup(core));
  groups.push(traceGroup(core));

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
  groups.push({ title: 'Lösungsweg Böschung – Sätze zum Hangwasser (A34R)', checks: seepageTextChecks(core) });

  // eigener Gleitkreis: Schritt im Lösungsweg und ohne eigenen Kreis unverändert
  const ownGroup = [];
  for (const oc of OWN_SOL_CASES) {
    const baseModel = oc.model();
    const base = core.computeSlope(baseModel);
    if (!base || !base.ok || !base.circle) {
      ownGroup.push(check(false, `${oc.name}: computeSlope ohne Kreis (${JSON.stringify(base && base.errors)})`));
      continue;
    }
    const circle = oc.own === 'prefill' ? ownCirclePrefill(base, baseModel) : oc.own;
    const model = sanitizeModel({ ...clone(baseModel), slope: { ...clone(baseModel.slope), ownCircle: circle } });
    const sl = core.computeSlope(model);
    if (!sl || !sl.ok || !sl.circle || !sl.ownCircle) {
      ownGroup.push(check(false, `${oc.name}: computeSlope ohne Kreis oder ohne sl.ownCircle (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    ownGroup.push(...caseChecks(oc.name, model, sl), ...ownSolutionChecks(oc.name, model, sl, baseModel, base, oc.expect));
  }
  const kinds = OWN_SOL_CASES.map((c) => c.expect);
  ownGroup.push(check(['<', '>', '≈'].every((r) => kinds.some((k) => k.rel === r)) && kinds.some((k) => k.reason),
    'Eigener Kreis: Fälle mit F_eigen <, ≈ und > F_min sowie ungültige Kreise'));
  groups.push({ title: 'Lösungsweg Böschung – eigener Gleitkreis', checks: ownGroup });
  const absent = examples.flatMap((ex) => [{ name: ex.id, model: sanitizeModel(clone(ex.model)) }, { name: `${ex.id} (SIA 267)`, model: siaModel(ex.model) }])
    .concat(BERM_CASES.map((c) => ({ name: c.name, model: c.model() })), SIA_CASES.map((c) => ({ name: c.name, model: c.model() })));
  groups.push({ title: 'Lösungsweg Böschung – ohne eigenen Kreis unverändert', checks: ownAbsentChecks(core, absent) });

  // freie Gleitfläche nach Spencer: Abschnitt im Lösungsweg, ohne Fläche ein Hinweis, ohne Umschalter unverändert
  const freeGroup = [];
  const governsSeen = new Set();
  let cohesiveSeen = false;
  let handDone = false;
  for (const fc of FREE_SOL_CASES) {
    const model = fc.model();
    const sl = core.computeSlope(model);
    if (!sl || !sl.ok || !sl.circle || !('free' in sl)) {
      freeGroup.push(check(false, `${fc.name}: computeSlope ohne Kreis oder ohne sl.free (${JSON.stringify(sl && sl.errors)})`));
      continue;
    }
    const baseModel = sanitizeModel({ ...clone(model), slope: { ...clone(model.slope), freeSurface: false } });
    const base = core.computeSlope(baseModel);
    if (sl.governs) governsSeen.add(sl.governs);
    if ((sl.warnings || []).some((w) => w.code === 'slFreeCohesive')) cohesiveSeen = true;
    freeGroup.push(...caseChecks(fc.name, model, sl), ...freeSolutionChecks(fc.name, model, sl, baseModel, base, fc.expect));
    if (!handDone && sl.free && !sl.design) {
      freeGroup.push(...freeNoneChecks(fc.name, model, sl, true));
      handDone = true;
    }
  }
  // echte Rechnung ohne zulässige Fläche: H 3, β = 85°, φ = 0, c 0.5 (Schlamm)
  const noneModel = noFreeModel();
  const noneSl = core.computeSlope(noneModel);
  const noneReal = Boolean(noneSl && noneSl.ok && noneSl.circle && noneSl.free === null);
  freeGroup.push(check(noneReal, `Spencer: β = 85°, φ = 0, c 0.5 – keine zulässige freie Fläche (sl.free = ${noneSl ? JSON.stringify(noneSl.free === null ? null : typeof noneSl.free) : '?'})`));
  if (noneReal) freeGroup.push(...freeNoneChecks('Spencer: β = 80° (H 5, φ 5°, c 60, γ 19)', noneModel, noneSl));
  freeGroup.push(check(governsSeen.has('free') && governsSeen.has('circle') && cohesiveSeen && handDone && noneReal,
    `Spencer: Fälle mit massgebender Fläche und massgebendem Kreis (${[...governsSeen].join(', ')}), mit Hinweis φ = 0, ohne Fläche (von Hand und gerechnet)`));
  // Startfläche „plane“ umfasst auch die flachen Ebenen, die ab dem Zugriss zum Gelände abknicken: Der Satz zur Herkunft
  // nannte nur „eine andere ebene Fläche“ (Änderungsprüfung 20.12.2026; steile Wand H 10 m, β 79.5°, GWS am Fuss)
  {
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-gws-auflast').model;
    const m = sanitizeModel({
      ...clone(ex), H: 10, q: 0, gws: 10,
      layers: [[1.25, 19, 18.5, 18], [1.2, 17.5, 16, 3], [30, 20, 27, 20]].map(([h, gamma, phi, c], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })),
      slope: { ...clone(ex.slope), angle: 79.5, Freq: 1.3, berms: [], water: 'level', freeSurface: true, ownCircle: null },
    });
    const sl = core.computeSlope(m);
    const start = sl && sl.free ? sl.free.start : null;
    const before = lang();
    const said = ['de', 'en'].map((lng) => {
      setLanguage(lng, { store: false });
      return slopeSolution(m, sl, { mode: 'explain', decimals: 2, lang: lng }).html;
    });
    setLanguage(before, { store: false });
    freeGroup.push(check(start === 'plane' && said[0].includes('mit einem Knick, ab dem sie unter 45° + φ/2 zum Gelände ansteigt') && said[1].includes('with a kink from which it rises to the ground at 45° + φ/2'),
      `Herkunft der Fläche „plane“: auch die ab dem Zugriss geknickte Ebene genannt (Start ${start})`));
    // mit SIA 267 heisst der Winkel 45° + φ_d/2 wie sonst im Schritt (Änderungsprüfung 20.12.2026)
    const md = sanitizeModel({ ...clone(m), slope: { ...clone(m.slope), method: 'sia267' } });
    const sd = core.computeSlope(md);
    setLanguage('de', { store: false });
    const saidD = slopeSolution(md, sd, { mode: 'explain', decimals: 2, lang: 'de' }).html;
    setLanguage(before, { store: false });
    freeGroup.push(check(sd && sd.design && sd.free && sd.free.start === 'plane' && /ansteigt\)/.test(saidD) && !saidD.includes('45° + φ/2') && /45° \+ φ<sub>d<\/sub>\/2/.test(saidD),
      `Herkunft der Fläche „plane“ mit SIA 267: 45° + φ_d/2 (Start ${sd && sd.free && sd.free.start})`));
  }
  // Knick unter dem vorderen Rand der Auflast (25.12.2026): Suche, Herkunft und Begründung nennen ihn; ohne Auflast steht nichts davon
  {
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-gws-auflast').model;
    const m = sanitizeModel({
      ...clone(ex), H: 5, q: 33, gws: null, layers: [{ id: 0, side: 'active', h: 50, gamma: 19, phi: 31.5, c: 0, ME: null }],
      slope: { ...clone(ex.slope), angle: 18.43, Freq: 1.3, qDist: 0.5, qWidth: null, berms: [], freeSurface: true, ownCircle: null },
    });
    const off = sanitizeModel({ ...clone(m), q: 0 });
    const sl = core.computeSlope(m);
    const slOff = core.computeSlope(off);
    const before = lang();
    const said = ['de', 'en'].map((lng) => {
      setLanguage(lng, { store: false });
      return [slopeSolution(m, sl, { mode: 'explain', decimals: 2, lang: lng }).html, slopeSolution(off, slOff, { mode: 'explain', decimals: 2, lang: lng }).html];
    });
    setLanguage(before, { store: false });
    const words = [['Knick genau unter dem vorderen Rand der Last', 'ging aus einer Fläche mit einem Knick unter dem vorderen Rand der Auflast hervor', 'steigt die Fläche unter der Last steiler an als davor'],
      ['kink exactly below the front edge of the load', 'developed from a surface with a kink below the front edge of the surcharge', 'rises more steeply below the load than in front of it']];
    freeGroup.push(check(sl && sl.free && sl.free.start === 'edge' && slOff && slOff.free && words.every((w, i) => w.every((s) => said[i][0].includes(s) && !said[i][1].includes(s))),
      `Herkunft der Fläche „edge“: Knick unter dem Lastrand genannt (DE und EN), ohne Auflast nicht (Start ${sl && sl.free && sl.free.start})`));
  }
  // Beginnt die Last ausserhalb des untersuchten Bereichs, gibt es keine solchen Flächen, und der Satz fehlt (Änderungsprüfung 25.12.2026)
  {
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-gws-auflast').model;
    const said = [20, 40].map((qDist) => {
      const m = sanitizeModel({
        ...clone(ex), H: 5, q: 33, gws: null, layers: [{ id: 0, side: 'active', h: 50, gamma: 19, phi: 31.5, c: 0, ME: null }],
        slope: { ...clone(ex.slope), angle: 18.43, Freq: 1.3, qDist, qWidth: null, berms: [], freeSurface: true, ownCircle: null },
      });
      const sl = core.computeSlope(m);
      return { inside: qDist < sl.geometry.xMax, says: slopeSolution(m, sl, { mode: 'exam', decimals: 2, lang: lang() }).html.includes(lang() === 'en' ? 'Because of the surcharge, the fine search' : 'Wegen der Auflast prüft die Feinsuche') };
    });
    freeGroup.push(check(said[0].inside && said[0].says && !said[1].inside && !said[1].says, 'Last ab 40 m ausserhalb des untersuchten Bereichs: kein Satz über Flächen mit Knick unter dem Lastrand, ab 20 m schon'));
  }
  // Kreis aus den Startkreisen bis unter eine Last mit Abstand: Der Satz sagt das und nicht, es habe einer am Rand gelegen (30.12.2026)
  {
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-gws-auflast').model;
    const m = sanitizeModel({
      ...clone(ex), H: 2.4, q: 32, gws: null, layers: [[1.5, 18, 2, 7], [30, 21, 33, 30]].map(([h, gamma, phi, c], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })),
      slope: { ...clone(ex.slope), method: 'sia267', angle: 60, qDist: 4.4, qWidth: 4, berms: [], freeSurface: false, ownCircle: null },
    });
    const sl = core.computeSlope(m);
    const before = lang();
    const said = ['de', 'en'].map((lng) => { setLanguage(lng, { store: false }); return slopeSolution(m, sl, { mode: 'explain', decimals: 2, lang: lng }).html; });
    setLanguage(before, { store: false });
    freeGroup.push(check(sl.circle.search.setback === true && sl.circle.search.rounds === 1 && said[0].includes('von dort kommt dieser Kreis') && !said[0].includes('Am Rand des Suchbereichs lag zuerst')
      && said[1].includes('this circle comes from there') && !said[1].includes('first lay at the edge of the search area'), 'Last weit hinter der Kante: Satz zu den Startkreisen bis unter die Last, kein Satz zum Rand der Suche'));
  }
  // Austritt genau auf der Böschungskante (Last 3 m dahinter): „auf der Krone“ widersprach dem Satz zur Suche (Änderungsprüfung 25.12.2026)
  {
    const ex = EXAMPLES.find((e) => e.id === 'boeschung-gws-auflast').model;
    const m = sanitizeModel({
      ...clone(ex), H: 5, q: 33, gws: null, layers: [{ id: 0, side: 'active', h: 50, gamma: 19, phi: 31.5, c: 0, ME: null }],
      slope: { ...clone(ex.slope), angle: 18.43, Freq: 1.3, qDist: 3, qWidth: null, berms: [], freeSurface: true, ownCircle: null },
    });
    const sl = core.computeSlope(m);
    const before = lang();
    const said = ['de', 'en'].map((lng) => {
      setLanguage(lng, { store: false });
      return ['overview', 'exam', 'explain'].map((mode) => slopeSolution(m, sl, { mode, decimals: 2, lang: lng }).html);
    });
    setLanguage(before, { store: false });
    freeGroup.push(check(sl && sl.free && Math.abs(sl.free.exit.x) < 1e-3 && said[0].every((h) => h.includes('Eintritt (rechts, auf der Krone)') && h.includes('Austritt (links, an der Böschungskante) bei (0.00 | 5.00) m'))
      && said[1].every((h) => h.includes('Entry (right, on the crest)') && h.includes('exit (left, at the top edge of the slope) at (0.00 | 5.00) m')),
    `Austritt genau auf der Kante heisst „an der Böschungskante“ (x = ${sl && sl.free && sl.free.exit.x.toFixed(4)}), der Eintritt dahinter „auf der Krone“`));
  }
  groups.push({ title: 'Lösungsweg Böschung – freie Gleitfläche nach Spencer', checks: freeGroup });
  groups.push({ title: 'Lösungsweg Böschung – ohne Umschalter Spencer unverändert', checks: freeOffChecks(core, examples.map((ex) => ({ name: ex.id, model: sanitizeModel(clone(ex.model)) }))) });
  groups.push({ title: 'Lösungsweg Böschung – F∞ im Urteil, „knapp erfüllt“, Taylor (21.12.2026)', checks: decisionChecks(core) });
  return groups;
}

// Entscheide vom 21.12.2026: F∞ der Schichten ohne Kohäsion im Urteil (Frage 9), „knapp erfüllt“ bei der freien Fläche
// (Vorschlag 5) und der Satz zu Taylor-Aufgaben (Vorschlag 3). Eigene Zahlen.
function decisionChecks(core) {
  const checks = [];
  const keep = lang();
  const gravel = (method = 'char') => bermModel({ H: 8 }, [bermLayer(0, 1.5, 19, 34, 0), bermLayer(1, 20, 20, 28, 30)], { angle: 40, method });
  const weak = (Freq) => bermModel({ H: 6 }, [bermLayer(0, 6.5, 19, 31, 6), bermLayer(1, 0.5, 18.5, 13, 2), bermLayer(2, 10, 20.5, 34, 15)], { angle: 30, Freq, freeSurface: true });
  const taylor = { de: 'Zu Taylor-Aufgaben: Das F der App gilt für tan φ und c gemeinsam', en: 'On Taylor problems: the app’s F applies to tan φ and c together' };
  const counted = { de: 'Für Schichten ohne Kohäsion (c = 0) zählt F∞ zum Urteil', en: 'For layers without cohesion (c = 0) F∞ counts in the verdict' };
  const closeText = { de: 'Knapp erfüllt – die Suche ist auf rund 1 % genau.', en: 'Only just satisfied – the search is accurate to about 1 %.' };
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const de = lng === 'de';
      for (const mode of MODES) {
        const tag = `[${lng}, ${mode}]`;
        const opts = { mode, decimals: 2, start: 1, lang: lng };
        // Kies über Lehm: F∞ der Kiesschicht massgebend, im Nachweis F_min = F_∞ = 0.80
        for (const method of ['char', 'sia267']) {
          const m = gravel(method);
          const sl = core.computeSlope(m);
          const html = slopeSolution(m, sl, opts).html;
          const proof = sectionsOf(html.slice(html.indexOf(PROOF_PART))).join('');
          const want = method === 'sia267' ? `F_{d} = F_{\\infty,d} = \\underline{\\underline{${fixed(sl.F, 2)}}}` : `F_{\\min} = F_{\\infty} = \\underline{\\underline{${fixed(sl.F, 2)}}}`;
          checks.push(check(sl.governs === 'infinite' && texLines(proof).some((l) => l.tex.startsWith(want)) && proofValue(proof) === fixed(sl.F, 2)
            && proof.includes(de ? 'Massgebend ist die unendlich lange Böschung in Schicht 1 (ohne Kohäsion)' : 'The infinite slope in layer 1 (without cohesion) governs')
            && html.includes(counted[lng]) && proof.includes(taylor[lng]) && verdictOf(proof) === 'bad'
            && proof.includes(de ? 'Warum zählt hier die unendlich lange Böschung?' : 'Why does the infinite slope count here?') === (mode === 'explain'),
          `Kies über Lehm (${method}) ${tag}: Nachweis „${want}“, Satz zur Schicht 1, F∞ zählt im Überschlag, Taylor-Satz, ✗`));
        }
        // nur Sand (keine Schicht mit Kohäsion): kein Taylor-Satz; Lehm-Beispiel (Kreis massgebend): Taylor-Satz, F∞ zählt nicht
        const sand = looseSand();
        const sandHtml = slopeSolution(sand, core.computeSlope(sand), opts).html;
        const lehm = exampleModel('boeschung-lehm');
        const lehmSl = core.computeSlope(lehm);
        const lehmHtml = slopeSolution(lehm, lehmSl, opts).html;
        checks.push(check(!sandHtml.includes(taylor[lng]) && sandHtml.includes(counted[lng]) && lehmSl.governs === 'circle' && lehmHtml.includes(taylor[lng]) && !lehmHtml.includes(counted[lng]),
          `Taylor-Satz ${tag}: nicht bei reinem Sand, beim Lehm-Beispiel ja; „F∞ zählt“ nur mit Schicht ohne Kohäsion`));
        // „knapp erfüllt“: weiche Schicht mit freier Fläche, F = 1.286 bei F_erf 1.28 (close) bzw. 1.25 (nicht)
        const near = weak(1.28);
        const nearSl = core.computeSlope(near);
        const nearProof = sectionsOf(slopeSolution(near, nearSl, opts).html.split(PROOF_PART)[1] || '').join('');
        const far = weak(1.25);
        const farProof = sectionsOf(slopeSolution(far, core.computeSlope(far), opts).html.split(PROOF_PART)[1] || '').join('');
        checks.push(check(nearSl.verdict.close === true && nearProof.includes(closeText[lng]) && verdictOf(nearProof) === 'ok' && !farProof.includes(closeText[lng]),
          `knapp erfüllt ${tag}: Satz „${closeText[lng]}“ bei F_erf 1.28, nicht bei 1.25`));
      }
    }
  } catch (error) {
    checks.push(check(false, `Entscheide 21.12.2026: Ausnahme ${error && error.stack ? error.stack : error}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}
