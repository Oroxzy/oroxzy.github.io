// Tests für die Stützmauer (retaining-wall.js) und ihre Meldungen (messages-wall.js).
// Der Erddruck kommt hier aus kleinen Fixtures nach dem Schema EP (docs/web/ARCHITEKTUR.md) mit vorgegebenem K;
// ist web/js/earth-pressure.js vorhanden, rechnet die letzte Gruppe zusätzlich mit dem echten Modul.
// Zahlenwerte der Referenzfälle stammen aus tools/reference_case_checks.js (Rechenergebnisse, keine Tabellen).
import { emptyModel, defaultModel, defaultWall } from './model.js';
import {
  computeWall, wallEmbedment, wallBaseDepth, wallAxisWithFallback, wallTippingValues, wallSlidingValues,
  wallSettlementFromProfile, WALL_GAMMA_CONCRETE, WALL_GAMMA_PASSIVE, WALL_FRICTION_FACTOR, WALL_GAMMA_E_INF,
} from './retaining-wall.js';
import { MESSAGES } from './messages-wall.js';
import { MESSAGES as ALL_MESSAGES } from './messages.js';
import { setLanguage } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-6) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const GAMMA_W = 10;

// Positive Fläche eines linearen Verlaufs (wie reference_case_checks.positiveLinearResultant)
function positiveArea(top, bottom, h) {
  if (h <= 0 || (top <= 0 && bottom <= 0)) return 0;
  if (top >= 0 && bottom >= 0) return 0.5 * (top + bottom) * h;
  if (top < 0) return 0.5 * bottom * (h - (h * -top) / (bottom - top));
  return 0.5 * top * ((h * top) / (top - bottom));
}

// EP-Fixture: Schichten mit vorgegebenem K (aktiv) bzw. K (passiv), Teilung am GWS (γ' = γ − 10),
// aktive Kohäsion netto (positive Fläche), optional Mindesterddruck mit Kmin, Netto-Wasser wie Desktop.
function makeEP({ H, T = 0, q = 0, gws = null, active = [], passive = [], pSole = 0, continueLast = true }) {
  const bottom = H + T;
  const side = (kind, layers, start, end, sv0, idOffset) => {
    const parts = [];
    let top = start;
    let sv = sv0;
    layers.forEach((layer, index) => {
      let low = top + layer.h;
      const last = index === layers.length - 1;
      if (last && continueLast) low = Math.max(low, end);
      low = Math.min(low, end);
      if (low <= top + 1e-12) return;
      const pieces = gws !== null && gws > top + 1e-12 && gws < low - 1e-12 ? [[top, gws, 1], [gws, low, 2]] : [[top, low, 0]];
      for (const [t, b, piece] of pieces) {
        const h = b - t;
        const wet = gws !== null && t >= gws - 1e-12;
        const gammaEff = wet ? layer.gamma - GAMMA_W : layer.gamma;
        const K = layer.K;
        const eTop = K * sv;
        const eBottom = eTop + K * gammaEff * h;
        const rect = eTop * h;
        const tri = 0.5 * (eBottom - eTop) * h;
        const Egross = rect + tri;
        const c = layer.c || 0;
        const sigmaC = c > 0 ? 2 * c * Math.sqrt(K) : 0;
        const Ec = sigmaC * h;
        let net = null;
        let min = null;
        let governs = 'gross';
        let E = Egross;
        if (kind === 'active' && c > 0) {
          net = { top: eTop - sigmaC, bottom: eBottom - sigmaC, E: positiveArea(eTop - sigmaC, eBottom - sigmaC, h) };
          governs = 'net';
          E = net.E;
          if (layer.Kmin) {
            const mt = (eTop / K) * layer.Kmin;
            const mb = (eBottom / K) * layer.Kmin;
            min = { top: mt, bottom: mb, E: 0.5 * (mt + mb) * h };
            if (min.E > net.E) {
              governs = 'min';
              E = min.E;
            }
          }
        }
        if (kind === 'passive' && c > 0) {
          net = { top: eTop + sigmaC, bottom: eBottom + sigmaC, E: Egross + Ec };
          governs = 'net';
          E = net.E;
        }
        parts.push({
          layerId: idOffset + index, nr: index + 1, piece, top: t, bottom: b, h, continued: b > top + layer.h + 1e-12,
          gamma: layer.gamma, gammaEff, wet, phi: layer.phi ?? 30, c, K, Kexact: K, Kmin: layer.Kmin ?? null, sv,
          eTop, eBottom, rect, tri, Egross, sigmaC, Ec, net, min, governs, E, zRel: null, z: null, pTop: eTop, pBottom: eBottom,
        });
        sv += gammaEff * h;
      }
      top = low;
    });
    const E = parts.reduce((s, p) => s + p.E, 0);
    return { kind, parts, E, Egross: parts.reduce((s, p) => s + p.Egross, 0), Ec: parts.reduce((s, p) => s + p.Ec, 0), z: null, phiMean: null };
  };
  let water = null;
  if (gws !== null && gws < H) {
    const hw = H - gws;
    const parts = [{ top: gws, bottom: H, eTop: 0, eBottom: GAMMA_W * hw, E: 0.5 * GAMMA_W * hw * hw, zRel: (2 * hw) / 3, z: gws + (2 * hw) / 3 }];
    if (T > 0) parts.push({ top: H, bottom: H + T, eTop: GAMMA_W * hw, eBottom: GAMMA_W * hw, E: GAMMA_W * hw * T, zRel: T / 2, z: H + T / 2 });
    water = { gws, hw, parts, E: parts.reduce((s, p) => s + p.E, 0), z: null };
  }
  return {
    ok: true, errors: [], warnings: [], issues: [], mode: 'wall', H, T, gws,
    bottomActive: bottom, bottomPassive: bottom,
    active: side('active', active, 0, bottom, q, 0),
    passive: T > 0 && passive.length ? side('passive', passive, H, bottom, pSole, active.length) : null,
    atRest: null, water, polygon: { active: null, passive: null, atRest: null }, ratio: null,
  };
}

// Modell und passender Erddruck für einen Fall
function wallCase({ H = 7, q = 0, qCategory = 'Q1', gws = null, alpha = 0, beta = 0, betaP = 0, layers, passive = [], wall = {}, continueLast = true }) {
  const model = emptyModel();
  Object.assign(model, { mode: 'wall', H, q, qCategory, gws, alpha, beta, betaP, continueLast });
  model.layers = [
    ...layers.map((layer, i) => ({ id: i, side: 'active', h: layer.h, gamma: layer.gamma, phi: layer.phi ?? 30, c: layer.c ?? 0, ME: layer.ME ?? null })),
    ...passive.map((layer, i) => ({ id: layers.length + i, side: 'passive', h: layer.h, gamma: layer.gamma, phi: layer.phi ?? 30, c: layer.c ?? 0, ME: null })),
  ];
  model.wall = { ...defaultWall(H), crown: 0, ...wall };
  const ep = makeEP({ H, T: wallEmbedment(model), q, gws, active: layers, passive, continueLast });
  return { model, ep };
}

// Rechteckfall: Fundament 350 × 50 cm, Wand 50 × 400 cm
const RECT = { bL: 100, bW: 50, bWtop: 50, bR: 200, hFL: 50, hFM: 50, hFR: 50, hW: 400, crown: 0 };
const SAND = [{ h: 20, gamma: 20, phi: 30, K: 0.3 }];
const codes = new Set();
const collect = (result) => {
  for (const item of [...result.errors, ...result.warnings]) codes.add(item.code);
  return result;
};
const run = (c, options) => collect(computeWall(c.model, c.ep, options));
const hasCode = (list, code) => list.some((item) => item.code === code);

export async function testGroups() {
  const groups = [];

  // ---------- Geometrie ----------
  {
    const checks = [];
    const r = run(wallCase({ H: 4.5, layers: SAND, wall: RECT }));
    const f = r.bodies.footing;
    const w = r.bodies.wall;
    const t = r.bodies.total;
    checks.push(check(r.ok && r.geometry.rectangles, 'Rechteckfall erkannt (zwei Rechtecke, α = 0)'));
    checks.push(check(near(f.A, 1.75) && near(f.xs, 1.75) && near(f.ys, 0.25), 'Rechteck Fundament: A = 3.5·0.5 = 1.75 m², x_s = 1.75 m, y_s = 0.25 m'));
    checks.push(check(near(w.A, 2.0) && near(w.xs, 1.25) && near(w.ys, 2.5), 'Rechteck Wand: A = 0.5·4 = 2.0 m², x_s = 1.0 + 0.25 m, y_s = 0.5 + 2.0 m'));
    checks.push(check(near(t.A, 3.75) && near(t.xs, (1.75 * 1.75 + 2 * 1.25) / 3.75) && near(t.ys, (1.75 * 0.25 + 2 * 2.5) / 3.75), 'Gesamtschwerpunkt aus beiden Rechtecken (gewichtet mit A)'));
    checks.push(check(near(t.G, 3.75 * WALL_GAMMA_CONCRETE) && WALL_GAMMA_CONCRETE === 25, 'Beton γ = 25 kN/m³: G = 93.75 kN/m'));
    checks.push(check(r.geometry.footing.length === 6 && r.geometry.wall.length === 4 && near(r.geometry.D, 4.5) && near(r.geometry.y.terrain, 4.5), 'Fundament-Sechseck, Wand-Viereck, Gelände auf y = D = 4.5 m'));
    checks.push(check(near(r.geometry.wallTop.right.x, 1.5) && near(r.geometry.wallTop.right.y, 4.5) && near(r.geometry.wallTop.left.x, 1.0), 'Wandkrone in m, y nach oben (Ursprung links unten)'));

    // Trapez-Fundament und Wand mit schräger Vorderseite (Vorschlagswerte H = 7 m)
    const d = run(wallCase({ H: 7, layers: SAND }));
    const wl = d.input.wall;
    const aF = (wl.bL * (wl.hFL + wl.hFM)) / 2 + wl.bW * wl.hFM + (wl.bR * (wl.hFR + wl.hFM)) / 2; // FundamentFlaeche (:373)
    const aW = ((wl.bW + wl.bWtop) / 2) * wl.hW; // WandFlaeche (:2218)
    checks.push(check(near(d.bodies.footing.A, aF / 1e4) && near(d.bodies.wall.A, aW / 1e4), 'Trapez: Flächen wie Desktop-Formeln (Fundament 12.425 m², Wand 8.575 m²)'));
    // Wand: Rechteck 105 × 700 (x 105–210) + Dreieck (70,0)-(105,0)-(105,700)
    const xsW = (157.5 * 73500 + ((70 + 105 + 105) / 3) * 12250) / 85750 / 100;
    const ysW = 1.75 + (7 * (140 + 2 * 105)) / (3 * (140 + 105));
    checks.push(check(near(d.bodies.wall.xs, xsW, 1e-9) && near(d.bodies.wall.ys, ysW, 1e-9), 'Trapez-Wand: Schwerpunkt von Hand (Rechteck + Dreieck)'));
    checks.push(check(!d.geometry.rectangles, 'Trapez ist kein Rechteckfall'));

    // Wandneigung α = 10°: Parallelogramm
    const a = run(wallCase({ H: 4.5, alpha: 10, layers: SAND, wall: RECT }));
    const dx = Math.tan((10 * Math.PI) / 180) * 4;
    checks.push(check(near(a.bodies.wall.A, 2.0) && near(a.bodies.wall.xs, 1.25 + dx / 2) && near(a.bodies.wall.ys, 2.5), 'Wandneigung α = 10°: Parallelogramm, x_s um tan α · h/2 verschoben'));
    checks.push(check(near(a.geometry.wallTop.right.x, 1.5 + dx) && near(a.geometry.terrainAtWall.right.x, 1.5 + dx), 'Wandrückseite oben um tan α · h_W nach rechts'));
    const k = run(wallCase({ H: 4.5, layers: SAND, wall: { ...RECT, crown: 50 } }));
    checks.push(check(near(k.bodies.wall.A, 0.5 * 4.5) && near(k.geometry.y.wallTop, 5.0) && near(k.geometry.y.terrain, 4.5), 'Kronenüberstand verlängert die Wand über das Gelände'));
    groups.push({ title: 'Stützmauer: Geometrie und Schwerpunkte', checks });
  }

  // ---------- Höhenlage ----------
  {
    const checks = [];
    const m = emptyModel();
    m.H = 7;
    m.wall = { ...m.wall, hW: 650, hFM: 50 };
    checks.push(check(near(wallBaseDepth(m), 7) && wallEmbedment(m) === 0, 'Desktop-Startbeispiel: h_W 650 + h_FM 50 cm, H 7 m → UK 7.0 m, T = 0'));
    m.H = 6;
    checks.push(check(near(wallEmbedment(m), 1), 'H 6 m → T = UK − H = 1.0 m'));
    m.H = 7.5;
    checks.push(check(wallEmbedment(m) === 0, 'UK über der Sohle → T = 0 (nie negativ)'));
    const dm = defaultModel();
    checks.push(check(near(wallBaseDepth(dm), 8.75) && near(wallEmbedment(dm), 1.75), 'Vorschlagswerte aus H 7 m: h_W = 700 cm, UK 8.75 m, T = 1.75 m'));
    checks.push(check(wallEmbedment({ H: 7, wall: { hW: 0, hFM: 50 } }) === 0 && wallBaseDepth({ wall: { hW: -1, hFM: 50 } }) === null, 'ungültige Masse → T = 0, UK = null'));

    const c = wallCase({ H: 7.5, layers: SAND, wall: { ...RECT, hW: 650, hFM: 50, hFL: 50, hFR: 50 } });
    const r = run(c);
    checks.push(check(hasCode(r.warnings, 'wallBaseAboveSole') && r.ok, 'UK über H: Hinweis wallBaseAboveSole'));
    const c2 = wallCase({ H: 4, layers: SAND, wall: RECT });
    c2.ep.T = 0.2;
    checks.push(check(hasCode(run(c2).warnings, 'wallEmbedmentMismatch'), 'Erddruck mit falschem T: Hinweis wallEmbedmentMismatch'));
    groups.push({ title: 'Stützmauer: Höhenlage h_W, H, T', checks });
  }

  // ---------- Eingabeprüfung ----------
  {
    const checks = [];
    const bad = (wall, extra = {}) => {
      const c = wallCase({ H: 4.5, layers: SAND, wall: { ...RECT, ...wall } });
      Object.assign(c.model, extra);
      return run(c);
    };
    let r = bad({ bWtop: 60 });
    checks.push(check(!r.ok && hasCode(r.errors, 'wallTopWiderThanBottom') && r.errors[0].field === 'wall.bWtop', 'Wandbreite oben > unten → Fehler mit Feld'));
    r = bad({ hFL: 60 });
    checks.push(check(hasCode(r.errors, 'wallFootLeftTooHigh'), 'h_FL > h_FM → Fehler'));
    r = bad({ hFR: 60 });
    checks.push(check(hasCode(r.errors, 'wallFootRightTooHigh'), 'h_FR > h_FM → Fehler'));
    r = bad({ bW: 0 });
    checks.push(check(r.errors.some((e) => e.code === 'wallValueNotPositive' && e.params.field === 'bW') && r.geometry === null, 'Wandbreite unten 0 → Fehler, keine Geometrie'));
    r = bad({ bL: -5 });
    checks.push(check(r.errors.some((e) => e.code === 'wallValueNegative' && e.params.field === 'bL'), 'negatives Mass → Fehler'));
    r = bad({ gammaE: 0 });
    checks.push(check(r.errors.some((e) => e.code === 'wallFactorInvalid' && e.params.field === 'gammaE'), 'γ_E = 0 → Fehler statt stillem Standardwert'));
    r = bad({}, { q: -1 });
    checks.push(check(hasCode(r.errors, 'wallSurchargeInvalid'), 'negative Auflast → Fehler'));
    const c = wallCase({ H: 4.5, layers: SAND, wall: RECT });
    r = collect(computeWall(c.model, null));
    checks.push(check(hasCode(r.errors, 'wallEarthPressureMissing') && r.geometry && r.bodies && r.tipping === null, 'ohne Erddruck: Fehler, Geometrie und Körper trotzdem da'));
    r = collect(computeWall(c.model, { ...c.ep, ok: false }));
    checks.push(check(hasCode(r.errors, 'wallEarthPressureInvalid') && r.tipping === null, 'Erddruck mit Fehlern → keine Nachweise'));
    const coh = wallCase({ H: 4.5, layers: [{ h: 20, gamma: 20, phi: 30, c: 10, K: 0.3 }], wall: RECT });
    for (const part of coh.ep.active.parts) part.Ec = 0;
    r = run(coh);
    checks.push(check(hasCode(r.errors, 'wallCohesionMissing') && r.tipping === null, 'c > 0 ohne Kohäsionskraft → Fehler (kein Ersatz mit φ = 30°)'));
    groups.push({ title: 'Stützmauer: Eingabeprüfung', checks });
  }

  // ---------- Kippachsen ----------
  {
    const checks = [];
    const base = { H: 4.5, q: 10, qCategory: 'G', layers: SAND, wall: RECT };
    const res = {};
    for (const axis of ['toeL', 'wallL', 'wallR', 'heelR']) res[axis] = run(wallCase({ ...base, wall: { ...RECT, axis } }));
    checks.push(check(near(res.toeL.axis.x, 0) && near(res.wallL.axis.x, 1.0) && near(res.wallR.axis.x, 1.5) && near(res.heelR.axis.x, 3.5), 'Kippachse x = 0, b_L, b_L + b_W, b'));
    checks.push(check(Object.values(res).every((r) => r.ok && r.axis.y === 0), 'alle vier Kippachsen rechnen, Achse in der Sohle (y = 0)'));
    const G = res.toeL.bodies.total.G;
    const xs = res.toeL.bodies.total.xs;
    checks.push(check(Object.values(res).every((r) => near(r.bodies.total.lever, xs - r.axis.x) && near(r.bodies.total.M, G * (xs - r.axis.x))), 'Hebel der Eigenlast = x_s − x_Kipp mit Vorzeichen'));
    checks.push(check(res.wallR.bodies.total.lever < 0 && res.wallR.moments.rows[0].use === 'drive' && !res.wallR.moments.rows[0].down, 'Last links der Achse: negativer Hebel, Moment ↑ kippend (Referenz :993)'));
    checks.push(check(res.toeL.moments.rows[0].use === 'stab' && res.toeL.moments.rows[0].down, 'Last rechts der Achse: positiver Hebel, Moment ↓ haltend'));
    // Gleichgewicht: Momente der Vertikallasten verschieben sich um ΣV·x_Achse, Druckmomente bleiben
    const vSum = (r) => r.moments.rows.filter((row) => row.kind !== 'pressure').reduce((s, row) => s + row.M, 0);
    const vForce = (r) => r.moments.rows.filter((row) => row.kind !== 'pressure').reduce((s, row) => s + row.F, 0);
    checks.push(check(Object.values(res).every((r) => near(vSum(r), vSum(res.toeL) - vForce(res.toeL) * r.axis.x, 1e-9)), 'Σ M der Vertikallasten(Achse) = Σ M(Kipp L) − ΣV·x_Achse'));
    checks.push(check(Object.values(res).every((r) => r.pressures.every((p, i) => near(p.M, res.toeL.pressures[i].M, 1e-12))), 'Druckmomente sind für alle Achsen gleich (Achse in der Sohle)'));
    checks.push(check(res.heelR.surcharge.M < 0 && !res.heelR.surcharge.resisting && res.heelR.surcharge.driving && res.heelR.sliding.Nsurcharge === 0, 'Kipp R: Auflast links der Achse wirkt kippend, auch bei Kategorie G (wie Desktop)'));
    checks.push(check(res.toeL.tipping.S > res.wallL.tipping.S && res.wallL.tipping.S > res.heelR.tipping.S, 'S_K nimmt von Kipp L nach Kipp R ab'));
    // Fallback
    const fb = run(wallCase({ ...base, wall: { ...RECT, bL: 0, axis: 'toeL' } }));
    checks.push(check(fb.axis.key === 'wallL' && fb.axis.fallback && hasCode(fb.warnings, 'wallAxisFallback'), 'Kipp L ohne Sporn → Wand L mit Hinweis'));
    checks.push(check(wallAxisWithFallback({ bL: 0, bW: 50, bR: 0 }, 'heelR') === 'wallL' && wallAxisWithFallback({ bL: 10, bW: 50, bR: 0 }, 'heelR') === 'toeL', 'Fallback-Reihenfolge wie Desktop (Kipp L, Wand L, Wand R, Kipp R)'));
    groups.push({ title: 'Stützmauer: Kippachsen und Hebel', checks });
  }

  // ---------- Referenzfälle ----------
  {
    const checks = [];
    // :325-361 Wasser in Kippen und Gleiten
    const tip = wallTippingValues({ stabRaw: 500, passiveRaw: 30, driveRaw: 200 + 60 * 3, gammaStab: 0.9, gammaE: 1.35 });
    checks.push(check(near(tip.MdriveDesign, 513, 1e-9) && near(tip.MstabDesign, 0.9 * 500 + 0.7 * 30, 1e-9), 'Referenz Wasser: Kippen treibend 1.35·(200 + 180) = 513'));
    const sl = wallSlidingValues({ N: 300, EAct: 80 + 60, EPass: 10, phi: 30, cDotL: 0, gammaE: 1.35, gammaPhi: 1.2 });
    checks.push(check(near(sl.denominator, 182, 1e-9) && near(sl.numerator, 0.8 * 300 * Math.tan(Math.PI / 6) / 1.2, 1e-9), 'Referenz Wasser: Gleiten treibend 1.35·(80 + 60) − 0.7·10 = 182'));
    checks.push(check(WALL_GAMMA_PASSIVE === 0.7 && WALL_FRICTION_FACTOR === 0.8 && WALL_GAMMA_E_INF === 0.7, 'feste Faktoren der Desktop-App: 0.7 passiv, 0.8 Reibung, 0.7 passiv beim Gleiten'));
    const wc = wallCase({ H: 4.5, gws: 2.5, layers: SAND, wall: RECT });
    const wr = run(wc);
    const water = wr.pressures.filter((p) => p.type === 'water');
    const hw = 2;
    checks.push(check(water.length === 1 && near(water[0].F, 0.5 * 10 * hw * hw) && !water[0].resisting && near(water[0].z, 2.5 + (2 * hw) / 3) && water[0].M < 0, 'Wasser aktiv: treibend, Angriff im unteren Drittel'));
    const actE = wr.pressures.filter((p) => !p.resisting).reduce((s, p) => s + p.F, 0);
    checks.push(check(near(wr.sliding.EAct, actE) && actE > wc.ep.active.E && near(actE - wc.ep.active.E, water[0].F), 'Wasser zählt beim Gleiten zum treibenden E'));
    const driveM = wr.moments.rows.filter((row) => row.use === 'drive').reduce((s, row) => s + Math.abs(row.M), 0);
    checks.push(check(near(wr.tipping.MdriveDesign, 1.35 * driveM) && wr.moments.rows.some((row) => row.type === 'water' && row.use === 'drive'), 'Wasser zählt beim Kippen zum treibenden Moment'));

    // :363-380 Geländekeil
    const wedgeWall = { bL: 50, bW: 50, bWtop: 50, bR: 400, hFL: 50, hFM: 50, hFR: 50, hW: 500, crown: 0 };
    const flat = run(wallCase({ H: 5.5, beta: 10, layers: SAND.map((l) => ({ ...l, gamma: 20 })), wall: { ...wedgeWall, terrainWedge: false } }));
    const wedge = run(wallCase({ H: 5.5, beta: 10, layers: SAND.map((l) => ({ ...l, gamma: 20 })), wall: { ...wedgeWall, terrainWedge: true } }));
    checks.push(check(near(flat.earthLoads.active.G, 400, 1e-9), 'Referenz Geländekeil: ohne Haken 4 m · 5 m · 20 = 400 kN/m'));
    checks.push(check(near(wedge.earthLoads.active.G - flat.earthLoads.active.G, 28.212, 0.001), 'Referenz Geländekeil: mit Haken nur das Dreieck ½·4·tan 10°·4·20 = 28.212'));
    checks.push(check(near(flat.earthLoads.active.xs, 3.0, 1e-9) && near(wedge.earthLoads.active.xs, (400 * 3 + 28.212 * (1 + (2 * 4) / 3)) / 428.212, 1e-4), 'Erdkörper-Schwerpunkt: Rechteck + Keildreieck'));

    // :382-411 Auflast als Widerstand
    const sur = { H: 5, q: 10, layers: SAND, wall: { bL: 45, bW: 50, bWtop: 50, bR: 390, hFL: 50, hFM: 50, hFR: 50, hW: 450, crown: 0, axis: 'toeL' } };
    const on = run(wallCase({ ...sur, qCategory: 'G' }));
    const ge = run(wallCase({ ...sur, qCategory: 'GE' }));
    const off = run(wallCase({ ...sur, qCategory: 'Q1' }));
    checks.push(check(near(on.surcharge.G, 39) && near(on.surcharge.lever, 2.9) && near(on.surcharge.Mresisting, 113.1) && on.surcharge.resisting, 'Referenz Auflast G: G = 10·3.9 = 39 kN, M = 39·2.9 = 113.1 kNm haltend'));
    checks.push(check(ge.surcharge.resisting && !off.surcharge.resisting && off.surcharge.Gresisting === 0 && run(wallCase({ ...sur, qCategory: 'Q2' })).surcharge.resisting === false, 'G und G,E wirken haltend, Q1 und Q2 nicht'));
    checks.push(check(near(on.sliding.N - off.sliding.N, 39) && near(on.tipping.stabRaw - off.tipping.stabRaw, 113.1), 'Auflast-Schalter ändert nur N und das haltende Moment'));
    checks.push(check(near(on.sliding.EAct, off.sliding.EAct) && near(on.tipping.driveRaw, off.tipping.driveRaw), 'Auflast wirkt im Erddruck immer (EP unverändert)'));
    checks.push(check(near(on.soilPressure.N, off.soilPressure.N) && near(off.soilPressure.Mv.surcharge, 39 * 2.9), 'Sohldruck mit voller Auflast, unabhängig von der Kategorie'));

    // :413-445 Setzung
    const profile = [
      { layerId: 0, nr: 1, top: 0, bottom: 3, ME: 20 },
      { layerId: 1, nr: 2, top: 3, bottom: 7, ME: 40 },
      { layerId: 2, nr: 3, top: 7, bottom: 9, ME: 80 },
    ];
    const s = wallSettlementFromProfile({ profile, base: 2, influenceDepth: 4.5, Js: 1.1, pressure: 180, width: 3 });
    checks.push(check(s.valid && near(s.hSum, 4.5) && near(s.MEm, 32.7273, 1e-4), 'Referenz Setzung: Einflusstiefe 4.5 m, M_E,m harmonisch = 32.7273 MN/m²'));
    checks.push(check(near(s.s, 0.01815, 1e-5) && near(s.sCm, 1.815, 1e-3), 'Referenz Setzung: s = 180·3·1.1/(1000·32.73) = 0.01815 m = 1.815 cm'));
    const st = wallCase({ H: 2, q: 0, layers: [{ h: 3, gamma: 20, phi: 30, K: 0.3, ME: 20 }, { h: 4, gamma: 20, phi: 30, K: 0.3, ME: 40 }, { h: 2, gamma: 20, phi: 30, K: 0.3, ME: 80 }], wall: { bL: 50, bW: 40, bWtop: 30, bR: 150, hFL: 40, hFM: 50, hFR: 40, hW: 150, crown: 0, influenceDepth: 4.5, Js: 1.1 } });
    const sr = run(st);
    const sp = sr.soilPressure;
    checks.push(check(sr.ok && sr.settlement && near(sr.settlement.MEm, 32.7273, 1e-4) && near(sr.settlement.base, 2), 'Setzung in computeWall: Sohle 2 m, dieselben Schichten → M_E,m = 32.7273'));
    checks.push(check(sr.settlement && near(sr.settlement.s, (sp.sigmaMean * sp.b * 1.1) / (1000 * sr.settlement.MEm)) && sr.settlement.layers.length === 2, 'Setzung mit σ_m und b aus dem Sohldruck (im Kern), Schichten 1 und 2 in der Einflusstiefe'));
    const noMe = wallCase({ H: 2, layers: [{ h: 3, gamma: 20, phi: 30, K: 0.3, ME: 20 }, { h: 4, gamma: 20, phi: 30, K: 0.3 }], wall: { ...st.model.wall } });
    const nr = run(noMe);
    checks.push(check(nr.settlement === null && nr.warnings.some((w) => w.code === 'wallSettlementNoME' && w.params.layer === 2), 'Setzung ohne M_E der betroffenen Schicht → Hinweis, keine Setzung'));
    const onlyT = wallCase({ H: 2, layers: SAND, wall: { ...st.model.wall, Js: null } });
    checks.push(check(hasCode(run(onlyT).warnings, 'wallSettlementInputMissing'), 'nur Einflusstiefe ohne J_s → Hinweis'));
    const none = run(wallCase({ H: 2, layers: SAND, wall: { ...st.model.wall, Js: null, influenceDepth: null } }));
    checks.push(check(none.settlement === null && !none.warnings.some((w) => /Settlement/.test(w.code)), 'ohne Setzungseingaben: keine Setzung, kein Hinweis'));
    groups.push({ title: 'Stützmauer: Referenzfälle Desktop (Wasser, Geländekeil, Auflast, Setzung)', checks });
  }

  // ---------- Kohäsion ----------
  {
    const checks = [];
    // :511-551 und Prüfung 2025: Schicht 1 K 0.403, Schicht 2 K 0.251 mit c = 10
    const layers = [{ h: 5, gamma: 21, phi: 25, K: 0.403 }, { h: 2, gamma: 20, phi: 32.5, c: 10, K: 0.251 }];
    const c = wallCase({ H: 7, q: 10, layers, wall: { bL: 300, bW: 50, bWtop: 50, bR: 50, hFL: 50, hFM: 50, hFR: 50, hW: 650, crown: 0 } });
    const r = run(c);
    const l2 = r.pressures.filter((p) => p.side === 'active' && p.nr === 2);
    const by = (type) => l2.find((p) => p.type === type);
    checks.push(check(r.ok && c.ep.T === 0 && l2.length === 3, 'Desktop-Startbeispiel der Stützmauer (T = 0): Schicht 2 in Rechteck, Dreieck, Kohäsion geteilt'));
    checks.push(check(near(by('rect').F, 57.73, 0.02) && near(by('tri').F, 10.04, 0.02) && near(by('cohesion').F, 20.04, 0.02), 'Referenz Kohäsion: E_Rechteck 57.73, E_Dreieck 10.04, E_c 20.04 kN/m'));
    checks.push(check(near(by('rect').F + by('tri').F - by('cohesion').F, 47.73, 0.02) && by('cohesion').resisting && by('cohesion').tStart === 0, 'netto 47.73 kN/m; Kohäsion haltend gebucht, Druck ab Oberkante'));
    const actGross = r.pressures.filter((p) => p.side === 'active' && p.type !== 'cohesion').reduce((s, p) => s + p.F, 0);
    checks.push(check(near(actGross - r.sliding.ECoh, 173.67, 0.02) && near(r.sliding.EActNet, 173.67, 0.02), 'Prüfung 2025: E_ah,korr = 173.67 kN/m'));
    checks.push(check(near(wallSlidingValues({ N: 1, EAct: 57.73 + 10.04, ECoh: 20.04, EPass: 0, phi: 30, cDotL: 0 }).denominator, 64.44, 0.02), 'Referenz: Kohäsion vor γ_E abgezogen, 1.35·47.73 = 64.44'));
    checks.push(check(near(r.tipping.MdriveDesign, 1.35 * (r.tipping.driveRaw - r.tipping.cohesionRaw)) && r.tipping.cohesionRaw > 0 && r.moments.rows.some((row) => row.use === 'cohesion'), 'Kippen: Kohäsionsmoment vom aktiven Moment abgezogen, haltende Seite ohne Kohäsion'));
    checks.push(check(near(r.tipping.MstabDesign, 0.9 * r.tipping.stabRaw + 0.7 * r.tipping.passiveRaw), 'Kippen haltend nur Eigenlast (·γ_stabil) und Passiv (·0.7)'));
    checks.push(check(near(by('rect').lever, 7 - (5 + 1)) && near(by('tri').lever, 7 - (5 + 4 / 3)), 'Hebel = D − z: Rechteck bei h/2, Dreieck bei 2h/3'));

    // :473-491 Zugabschnitt: e_oben 0, e_unten 20, E_c 40, h 4 → netto 10 im unteren Dreieck
    const tc = wallCase({ H: 4, layers: [{ h: 4, gamma: 20, phi: 30, c: 10, K: 0.25 }], wall: { ...RECT, hW: 350, hFM: 50 } });
    const tr = run(tc);
    const parts = tr.pressures.filter((p) => p.side === 'active');
    const sum = (type) => parts.filter((p) => p.type === type).reduce((s, p) => s + p.F, 0);
    const net = sum('rect') + sum('tri') - sum('cohesion');
    checks.push(check(near(parts[0].tStart, 2) && near(parts[0].hPressure, 2), 'Referenz Zugabschnitt: Druckbeginn t0 = 2 m, h_Druck = 2 m'));
    checks.push(check(near(sum('rect'), 20) && near(sum('tri'), 10) && near(sum('cohesion'), 20) && near(net, 10), 'Referenz Zugabschnitt: Rechteck 20, Dreieck 10, Kohäsion 20 → netto 10 kN/m'));
    const zNet = parts.reduce((s, p) => s + (p.type === 'cohesion' ? -1 : 1) * p.F * p.z, 0) / net;
    checks.push(check(near(zNet, 10 / 3), 'Referenz Zugabschnitt: Resultierende netto bei 10/3 m (unteres Drittel des Druckdreiecks)'));

    // Mindesterddruck: EP sagt 'min' → Rechteck/Dreieck aus Mindest-Ordinaten; Option minPressure: false = Desktop
    const mc = wallCase({ H: 7, q: 10, layers: [layers[0], { ...layers[1], Kmin: 0.2 }], wall: c.model.wall });
    const mPart = mc.ep.active.parts.find((p) => p.nr === 2);
    const mr = run(mc);
    const mRows = mr.pressures.filter((p) => p.side === 'active' && p.nr === 2);
    checks.push(check(mPart.governs === 'min' && mRows.length === 2 && mRows.every((p) => p.source === 'min') && near(mRows[0].F + mRows[1].F, mPart.min.E) && hasCode(mr.warnings, 'wallMinPressureGoverns'), 'Mindesterddruck massgebend: Kippen/Gleiten mit E_min, ohne Kohäsion, mit Hinweis'));
    const dr = run(mc, { minPressure: false });
    checks.push(check(dr.pressures.filter((p) => p.side === 'active' && p.nr === 2).length === 3 && near(dr.sliding.EActNet, 173.67, 0.02) && !hasCode(dr.warnings, 'wallMinPressureGoverns'), 'Option minPressure: false rechnet wie der Desktop (Kohäsions-Split)'));

    // Passive Kohäsion haltend
    const pc = wallCase({ H: 4, layers: SAND, passive: [{ h: 2, gamma: 20, phi: 30, c: 5, K: 3 }], wall: { ...RECT, hW: 400, hFM: 50, hFL: 50, hFR: 50 } });
    const pr = run(pc);
    const pp = pr.pressures.filter((p) => p.side === 'passive');
    checks.push(check(pc.ep.T > 0 && pp.some((p) => p.type === 'cohesion') && pp.some((p) => p.type === 'tri') && !pp.some((p) => p.type === 'rect') && pp.every((p) => p.resisting && p.M > 0) && near(pp.reduce((s, p) => s + p.F, 0), pc.ep.passive.E), 'Passiv: Kohäsion und Dreieck haltend (Rechteck mit 0 entfällt), Σ = E_ph'));
    checks.push(check(near(pr.sliding.EPass, pc.ep.passive.E) && near(pr.tipping.passiveRaw, pp.reduce((s, p) => s + p.M, 0)), 'Passiv zählt beim Gleiten (·0.7) und Kippen (·0.7)'));
    groups.push({ title: 'Stützmauer: Kohäsion (Split, Zugabschnitt, Mindesterddruck, passiv)', checks });
  }

  // ---------- Sohlschicht ----------
  {
    const checks = [];
    const two = [{ h: 1, gamma: 20, phi: 25, c: 5, K: 0.4 }, { h: 2, gamma: 20, phi: 35, c: 12, K: 0.27 }];
    const sole = (hW, hFM, continueLast = true) => run(wallCase({ H: (hW + hFM) / 100, layers: two, continueLast, wall: { ...RECT, hW, hFM, hFL: hFM, hFR: hFM } }));
    let r = sole(100, 50);
    checks.push(check(r.ok && r.sliding.sole.phi === 35 && r.sliding.sole.c === 12 && r.sliding.sole.nr === 2, 'Referenz Sohlschicht: UK 1.5 m in Schicht 2 → φ 35°, c 12'));
    checks.push(check(near(r.sliding.cDotL, (12 / 1.5) * 3.5) && near(r.sliding.tanPhi, Math.tan((35 * Math.PI) / 180)), 'c_d·L = c/γ_c · b, tan φ der Sohlschicht'));
    r = sole(60, 40);
    checks.push(check(r.ok && r.sliding.sole.phi === 35, 'UK genau auf der inneren Grenze (1.0 m) → untere Schicht'));
    r = sole(250, 50, false);
    checks.push(check(r.ok && r.sliding.sole.phi === 35, 'UK genau auf der Unterkante der letzten Schicht (3.0 m, ohne Fortsetzung) → gültig'));
    r = sole(255, 50, false);
    checks.push(check(!r.ok && hasCode(r.errors, 'wallSoleOutsideLayers') && r.tipping === null, 'UK unter dem erfassten Profil (ohne Fortsetzung) → Fehler, nicht still ersetzt'));
    r = sole(255, 50, true);
    checks.push(check(r.ok && r.sliding.sole.nr === 2, 'mit „unterste Schicht fortsetzen“ reicht Schicht 2 bis unter die UK'));
    groups.push({ title: 'Stützmauer: Sohlschicht für das Gleiten', checks });
  }

  // ---------- Sohldruck ----------
  {
    const checks = [];
    // im Kern: breites Fundament, wenig Erddruck
    const k = run(wallCase({ H: 4.5, layers: [{ h: 20, gamma: 20, phi: 30, K: 0.1 }], wall: RECT }));
    const s = k.soilPressure;
    checks.push(check(s.valid && s.inCore && !s.gaping && near(s.kern, 3.5 / 6) && s.e <= s.kern, 'Resultierende im Kern: e ≤ b/6'));
    checks.push(check(near(s.sigmaMax, (s.N / s.b) * (1 + (6 * s.e) / s.b)) && near(s.sigmaMin, (s.N / s.b) * (1 - (6 * s.e) / s.b)), 'σ_max/min = N/b·(1 ± 6e/b)'));
    checks.push(check(near(((s.sigmaMax + s.sigmaMin) / 2) * s.b, s.N, 1e-9), 'Gleichgewicht: Spannungstrapez ergibt N'));
    const [sL, sR] = s.maxAt === 'left' ? [s.sigmaMax, s.sigmaMin] : [s.sigmaMin, s.sigmaMax];
    const xTrap = (s.b * (sL + 2 * sR)) / (3 * (sL + sR));
    checks.push(check(near(xTrap, s.xR, 1e-9), 'Gleichgewicht: Schwerpunkt des Spannungstrapezes = x_R'));
    // klaffende Fuge: kurzer Sporn, grosser Erddruck
    const g = run(wallCase({ H: 4.5, q: 20, layers: [{ h: 20, gamma: 20, phi: 30, K: 0.5 }], wall: { ...RECT, bR: 120 } }));
    const t = g.soilPressure;
    checks.push(check(t.valid && t.gaping && !t.inCore && t.e > t.kern, 'Resultierende ausserhalb des Kerns: klaffende Fuge'));
    checks.push(check(near(t.a, t.b / 2 - t.e) && near(t.bContact, 3 * t.a) && near(t.sigmaMax, (2 * t.N) / (3 * t.a)) && t.sigmaMin === 0, 'b_Druck = 3a, σ_max = 2N/(3a), σ_min = 0'));
    checks.push(check(near((t.sigmaMax * t.bContact) / 2, t.N, 1e-9), 'Gleichgewicht: Druckdreieck ergibt N'));
    const balanced = (r) => {
      const sp = r.soilPressure;
      const mv = r.bodies.total.G * r.bodies.total.xs + (r.earthLoads.total ? r.earthLoads.total.G * r.earthLoads.total.xs : 0) + r.surcharge.G * r.surcharge.x;
      const mh = r.pressures.reduce((sum, p) => sum + p.M, 0);
      return near(sp.N * sp.xR, mv + mh, 1e-9) && near(sp.Mv.total, mv, 1e-9) && near(sp.Mh, mh, 1e-9);
    };
    checks.push(check(balanced(k) && balanced(g), 'Momentengleichgewicht um die linke Fundamentkante: N·x_R = Σ G·x + Σ Druckmomente (beide Fälle)'));
    checks.push(check(near(g.soilPressure.N, g.bodies.total.G + g.earthLoads.total.G + g.surcharge.G), 'N im Sohldruck = Beton + Erde + volle Auflast'));
    // Resultierende ausserhalb der Sohle
    const out = run(wallCase({ H: 4.5, q: 200, layers: [{ h: 20, gamma: 20, phi: 30, K: 0.9 }], wall: { ...RECT, bR: 20, bL: 20 } }));
    checks.push(check(!out.soilPressure.valid && hasCode(out.warnings, 'wallResultantOutsideBase') && out.ok, 'Resultierende ausserhalb der Sohle: Hinweis, kein Sohldruck'));
    groups.push({ title: 'Stützmauer: Sohldruck (Kern, klaffende Fuge)', checks });
  }

  // ---------- Gleichgewicht, Summen, Skizze ----------
  {
    const checks = [];
    const c = wallCase({ H: 5, q: 10, qCategory: 'G', gws: 3, layers: [{ h: 2, gamma: 19, phi: 30, K: 0.33 }, { h: 10, gamma: 21, phi: 32.5, c: 5, K: 0.28 }], passive: [{ h: 3, gamma: 20, phi: 30, K: 3.0 }], wall: { ...defaultWall(5), terrainWedge: true }, beta: 10, betaP: -10 });
    const r = run(c);
    checks.push(check(r.ok, 'Mischfall (GWS, Kohäsion, Passiv, Geländekeil) rechnet ohne Fehler'));
    const rows = r.moments.rows;
    const sumUse = (u) => rows.filter((row) => row.use === u).reduce((s, row) => s + Math.abs(row.M), 0);
    checks.push(check(['stab', 'drive', 'passive', 'cohesion'].every((u) => near(sumUse(u), r.moments.sums[`${u}Raw`])), 'Summen der Momententabelle nach ↓/↑ und Art'));
    checks.push(check(rows.every((row) => row.down === row.M >= 0), 'Richtung ↓ für M ≥ 0, ↑ für M < 0'));
    checks.push(check(near(r.sliding.Nweights, r.bodies.total.G + r.earthLoads.total.G) && near(r.sliding.N, r.sliding.Nweights + r.surcharge.G), 'N = G_Beton + G_Erde + q·b_R (Kategorie G, Achse links)'));
    const netActive = r.pressures.filter((p) => p.side === 'active').reduce((s, p) => s + (p.resisting ? -p.F : p.F), 0);
    checks.push(check(near(netActive, c.ep.active.E, 1e-9), 'Σ aktive Druckanteile (Rechteck + Dreieck − Kohäsion) = E_ah aus dem Erddruck'));
    checks.push(check(r.earthLoads.faces.some((f) => f.wet) && r.earthLoads.faces.filter((f) => f.wet).every((f) => f.gamma === (f.side === 'active' ? 21 : 20) - 10) && r.earthLoads.faces.filter((f) => !f.wet).every((f) => f.gamma === (f.side === 'active' ? (f.nr === 1 ? 19 : 21) : 20)), 'Erdkörper unter GWS mit γ\' = γ − 10, darüber mit γ (wie Desktop-Teilschichten)'));
    const faceG = r.earthLoads.faces.reduce((s, f) => s + f.G, 0);
    const faceA = r.earthLoads.faces.reduce((s, f) => s + f.A * f.gamma, 0);
    checks.push(check(near(faceG, r.earthLoads.total.G) && near(faceA, faceG), 'Erdkörper: G = A·γ je Fläche, Summe = Erdlast'));
    checks.push(check(r.earthLoads.passive && r.earthLoads.passive.G > 0 && r.earthLoads.faces.some((f) => f.side === 'passive'), 'Erde über dem Sporn als haltende Last'));
    const pts = [...r.geometry.footing, ...r.geometry.wall, ...r.earthLoads.faces.flatMap((f) => f.points)];
    checks.push(check(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= -1e-9 && p.y >= -1e-9) && r.earthLoads.faces.every((f) => f.points.length >= 3), 'Skizze: alle Punkte in m, x ≥ 0, y ≥ 0'));
    checks.push(check(r.earthLoads.regions.active.length >= 3 && r.earthLoads.regions.passive.length >= 3 && near(r.earthLoads.passiveSurface, r.geometry.y.passiveSurface), 'Erdkörper-Umrisse aktiv/passiv und passive Geländehöhe für die Skizze'));
    checks.push(check(r.pressures.every((p) => near(p.lever, r.geometry.D - p.z) && near(p.y, p.lever)), 'Druckanteile: Hebel = Höhe über der Sohle = D − z'));
    const json = JSON.parse(JSON.stringify(r));
    checks.push(check(json.tipping && typeof json.tipping.S === 'number', 'Ergebnis lässt sich als JSON speichern'));
    // Geländekeil passiv: β_p = −10° (Gelände fällt vor der Wand ab) gibt weniger Erde über dem Sporn als β_p = 0
    const flatP = run(wallCase({ H: 5, q: 10, qCategory: 'G', gws: 3, layers: [{ h: 2, gamma: 19, phi: 30, K: 0.33 }, { h: 10, gamma: 21, phi: 32.5, c: 5, K: 0.28 }], passive: [{ h: 3, gamma: 20, phi: 30, K: 3.0 }], wall: { ...defaultWall(5), terrainWedge: true }, beta: 10, betaP: 0 }));
    checks.push(check(r.earthLoads.passive.G < flatP.earthLoads.passive.G && r.earthLoads.betaPassive === 10, 'passiver Geländekeil folgt β_p (fällt bei β_p < 0 von der Wand weg)'));
    groups.push({ title: 'Stützmauer: Gleichgewicht, Summen, Skizze', checks });
  }

  // ---------- Echtes Erddruck-Modul ----------
  {
    const checks = [];
    let mod = null;
    try {
      mod = await import('./earth-pressure.js');
    } catch {
      mod = null;
    }
    if (!mod || typeof mod.computeEarthPressure !== 'function') {
      checks.push(check(true, 'earth-pressure.js noch nicht vorhanden – übersprungen'));
    } else {
      const model = defaultModel();
      model.mode = 'wall';
      const ep = mod.computeEarthPressure(model, { T: wallEmbedment(model) });
      const r = collect(computeWall(model, ep));
      checks.push(check(ep && near(ep.T, wallEmbedment(model), 1e-9), 'computeEarthPressure übernimmt T = wallEmbedment(model)'));
      checks.push(check(r.ok && Number.isFinite(r.tipping.S) && Number.isFinite(r.sliding.F) && r.soilPressure.valid, `Startbeispiel mit echtem Erddruck: S_K = ${r.tipping ? r.tipping.S.toFixed(2) : '–'}, F_G = ${r.sliding ? r.sliding.F.toFixed(2) : '–'}`));
      const noMin = ep.active.parts.every((p) => p.governs !== 'min');
      if (noMin) {
        const netActive = r.pressures.filter((p) => p.side === 'active').reduce((s, p) => s + (p.resisting ? -p.F : p.F), 0);
        checks.push(check(near(netActive, ep.active.E, 1e-6), 'Σ aktive Druckanteile = E_ah des Erddruck-Moduls'));
      }
      checks.push(check(r.pressures.every((p) => Number.isFinite(p.F) && Number.isFinite(p.M)), 'alle Druckanteile endlich'));
      const wm = defaultModel();
      Object.assign(wm, { mode: 'wall', gws: 4 });
      const wep = mod.computeEarthPressure(wm, { T: wallEmbedment(wm) });
      const wr = collect(computeWall(wm, wep));
      checks.push(check(wr.ok && wr.pressures.some((p) => p.type === 'water'), 'mit GWS: Wasser als treibender Anteil'));
    }
    groups.push({ title: 'Stützmauer mit echtem Erddruck-Modul', checks });
  }

  // ---------- Meldungen ----------
  {
    const checks = [];
    const samples = [{}, { field: 'bW', layer: 2, depth: 3.5, H: 3, value: 1.2, expected: 1.5, from: 'toeL', to: 'wallL', side: 'active' }];
    for (const [code, fn] of Object.entries(MESSAGES)) {
      let ok = code.startsWith('wall');
      for (const params of samples) {
        setLanguage('de', { store: false });
        const de = fn(params);
        setLanguage('en', { store: false });
        const en = fn(params);
        ok = ok && typeof de === 'string' && typeof en === 'string' && de.length > 0 && en.length > 0 && de !== en && !/undefined|NaN|null/.test(de + en);
      }
      setLanguage('de', { store: false });
      checks.push(check(ok, `Meldung ${code} in DE und EN`));
    }
    const missing = [...codes].filter((code) => !ALL_MESSAGES[code]);
    checks.push(check(missing.length === 0, `alle von computeWall gelieferten Codes haben Texte${missing.length ? ` (fehlt: ${missing.join(', ')})` : ''}`));
    checks.push(check(codes.size >= 10, `Tests decken ${codes.size} Meldungscodes ab`));
    setLanguage('en', { store: false });
    const en = ALL_MESSAGES.wallAxisFallback({ from: 'toeL', to: 'wallL' });
    setLanguage('de', { store: false });
    const de = ALL_MESSAGES.wallAxisFallback({ from: 'toeL', to: 'wallL' });
    checks.push(check(/Kipp L/.test(de) && /Wand L/.test(de) && /tilt L/.test(en), 'Kippachsen-Namen wie im Desktop-Fenster (Kipp L, Wand L …)'));
    groups.push({ title: 'Stützmauer: Meldungen DE/EN', checks });
  }

  return groups;
}
