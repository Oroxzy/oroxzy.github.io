// Tests für die Stützmauer (retaining-wall.js) und ihre Meldungen (messages-wall.js).
// Der Erddruck kommt hier aus kleinen Fixtures nach dem Schema EP (docs/web/ARCHITEKTUR.md) mit vorgegebenem K;
// ist web/js/earth-pressure.js vorhanden, rechnet die letzte Gruppe zusätzlich mit dem echten Modul.
// Zahlenwerte der Referenzfälle stammen aus tools/reference_case_checks.js (Rechenergebnisse, keine Tabellen).
import { emptyModel, defaultModel, defaultWall } from './model.js';
import {
  computeWall, wallEmbedment, wallBaseDepth, wallAxisWithFallback, wallTippingValues, wallSlidingValues,
  wallSettlementFromProfile, WALL_GAMMA_CONCRETE, WALL_GAMMA_PASSIVE, WALL_FRICTION_FACTOR, WALL_GAMMA_E_INF,
  wallPressurePlane, wallEarthPressureOptions, WALL_GAMMA_Q, WALL_GAMMA_G_SURCHARGE, WALL_GAMMA_WATER_TIPPING, WALL_GAMMA_WATER_SLIDING,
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
// plane: Ebene durch das Fersenende wie computeEarthPressure(model, wallEarthPressureOptions(model)) – die oberste
// aktive Schicht beginnt bei z = plane.top (über OK Gelände an der Wand, wenn das Gelände ansteigt).
function makeEP({ H, T = 0, q = 0, gws = null, active = [], passive = [], pSole = 0, continueLast = true, plane = null }) {
  const bottom = H + T;
  const side = (kind, layers, start, end, sv0, idOffset, firstTop = start) => {
    const parts = [];
    let top = firstTop;
    let boundary = start;
    let sv = sv0;
    layers.forEach((layer, index) => {
      boundary += layer.h;
      let low = boundary;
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
          layerId: idOffset + index, nr: index + 1, piece, top: t, bottom: b, h, continued: b > boundary + 1e-12,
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
  const activeTop = plane ? plane.top : 0;
  return {
    ok: true, errors: [], warnings: [], issues: [], mode: 'wall', H, T, gws, q,
    bottomActive: bottom, bottomPassive: bottom, activeTop, plane,
    active: side('active', active, 0, bottom, q, 0, activeTop),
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
  const ep = makeEP({ H, T: wallEmbedment(model), q, gws, active: layers, passive, continueLast, plane: wallPressurePlane(model) });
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
    // Abweichung vom Desktop (Partialfaktoren-Tabelle): Wasser beim Kippen mit 1.05, beim Gleiten mit 1.20 statt γ_E
    const rowsOf = (r, group) => r.moments.rows.filter((row) => row.use === 'drive' && row.group === group).reduce((s, row) => s + Math.abs(row.M), 0);
    const earthM = rowsOf(wr, 'earth');
    const waterM = rowsOf(wr, 'water');
    checks.push(check(WALL_GAMMA_WATER_TIPPING === 1.05 && WALL_GAMMA_WATER_SLIDING === 1.2 && waterM > 0 && near(wr.tipping.MdriveDesign, 1.35 * earthM + 1.05 * waterM) && wr.moments.rows.some((row) => row.type === 'water' && row.use === 'drive'),
      'Wasser zählt beim Kippen zum treibenden Moment, mit 1.05 statt γ_E'));
    checks.push(check(near(wr.sliding.EWater, water[0].F) && near(wr.sliding.denominator, 1.35 * (wr.sliding.EAct - wr.sliding.EWater) + 1.2 * wr.sliding.EWater),
      'Wasser beim Gleiten mit 1.20 statt γ_E'));
    const tipW = wallTippingValues({ stabRaw: 500, passiveRaw: 30, driveRaw: 380, waterRaw: 180, gammaStab: 0.9, gammaE: 1.35 });
    const slW = wallSlidingValues({ N: 300, EAct: 140, EWater: 60, EPass: 10, phi: 30, cDotL: 0, gammaE: 1.35, gammaPhi: 1.2 });
    checks.push(check(near(tipW.MdriveDesign, 1.35 * 200 + 1.05 * 180, 1e-9) && near(slW.denominator, 1.35 * 80 + 1.2 * 60 - 0.7 * 10, 1e-9),
      'Faktoren je Anteil: Kippen 1.35·200 + 1.05·180, Gleiten 1.35·80 + 1.20·60 − 0.7·10'));

    // :363-380 Geländekeil – Abweichung vom Desktop: Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende, die
    // Erde bis dorthin zählt immer mit dem Geländekeil; der Haken wall.terrainWedge ändert nichts mehr (nur Rundreise)
    const wedgeWall = { bL: 50, bW: 50, bWtop: 50, bR: 400, hFL: 50, hFM: 50, hFR: 50, hW: 500, crown: 0 };
    const flat = run(wallCase({ H: 5.5, beta: 10, layers: SAND.map((l) => ({ ...l, gamma: 20 })), wall: { ...wedgeWall, terrainWedge: false } }));
    const wedge = run(wallCase({ H: 5.5, beta: 10, layers: SAND.map((l) => ({ ...l, gamma: 20 })), wall: { ...wedgeWall, terrainWedge: true } }));
    checks.push(check(near(flat.earthLoads.active.G, 428.212, 0.001) && near(wedge.earthLoads.active.G, flat.earthLoads.active.G, 1e-9),
      'Erde bis zur Ebene durch das Fersenende: 4·5·20 = 400 + Keil ½·4·(4·tan 10°)·20 = 28.212, mit und ohne Haken „Geländekeil“'));
    checks.push(check(near(flat.earthLoads.active.xs, (400 * 3 + 28.212 * (1 + (2 * 4) / 3)) / 428.212, 1e-4), 'Erdkörper-Schwerpunkt: Rechteck + Keildreieck'));
    const pl = flat.pressurePlane;
    checks.push(check(pl && pl.heel && near(pl.x, 5) && near(pl.raise, 4 * Math.tan(Math.PI / 18), 1e-9) && near(pl.topY, 5.5 + pl.raise, 1e-9) && pl.alpha === 0 && pl.matches,
      'Ebene durch das Fersenende: x = b, Δh = b_R·tan β, Oberkante D + Δh, lotrecht'));
    checks.push(check(flat.pressures.filter((p) => p.side === 'active').every((p) => near(p.x, 5)) && flat.pressures.length === 1 && near(flat.pressures[0].lever, (5.5 + pl.raise) / 3, 1e-9),
      'Druckanteile auf der Ebene: x = b, Dreieck über die Höhe D + Δh, Hebel (D + Δh)/3'));

    // :382-411 Auflast als Widerstand
    const sur = { H: 5, q: 10, layers: SAND, wall: { bL: 45, bW: 50, bWtop: 50, bR: 390, hFL: 50, hFM: 50, hFR: 50, hW: 450, crown: 0, axis: 'toeL' } };
    const on = run(wallCase({ ...sur, qCategory: 'G' }));
    const ge = run(wallCase({ ...sur, qCategory: 'GE' }));
    const off = run(wallCase({ ...sur, qCategory: 'Q1' }));
    checks.push(check(near(on.surcharge.G, 39) && near(on.surcharge.lever, 2.9) && near(on.surcharge.Mresisting, 113.1) && on.surcharge.resisting, 'Referenz Auflast G: G = 10·3.9 = 39 kN, M = 39·2.9 = 113.1 kNm haltend'));
    checks.push(check(ge.surcharge.resisting && !off.surcharge.resisting && off.surcharge.Gresisting === 0 && run(wallCase({ ...sur, qCategory: 'Q2' })).surcharge.resisting === false, 'G und G,E wirken haltend, Q1 und Q2 nicht'));
    checks.push(check(near(on.sliding.N - off.sliding.N, 39) && near(on.tipping.stabRaw - off.tipping.stabRaw, 113.1), 'Auflast-Schalter ändert nur N und das haltende Moment'));
    checks.push(check(near(on.sliding.EAct, off.sliding.EAct) && near(on.tipping.driveRaw, off.tipping.driveRaw), 'Auflast wirkt im Erddruck immer (EP unverändert)'));
    // Abweichung vom Desktop: Erddruck aus der Auflast mit γ_Q = 1.5 (veränderlich) bzw. γ_G = 1.35 (ständig) statt γ_E
    const qPart = (r) => r.pressures.filter((p) => p.type === 'surcharge');
    const Kq = SAND[0].K * 10;
    checks.push(check(qPart(off).length === 1 && near(qPart(off)[0].F, Kq * off.geometry.D) && near(off.sliding.ESurcharge, qPart(off)[0].F) && near(off.tipping.surchargeRaw, Math.abs(qPart(off)[0].M)),
      'Anteil der Auflast K·q·h als eigener Druckanteil'));
    checks.push(check(WALL_GAMMA_Q === 1.5 && WALL_GAMMA_G_SURCHARGE === 1.35 && off.tipping.gammaQ === 1.5 && on.tipping.gammaQ === 1.35 && ge.sliding.gammaQ === 1.35
      && near(off.tipping.MdriveDesign, 1.35 * off.tipping.earthRaw + 1.5 * off.tipping.surchargeRaw)
      && near(off.sliding.denominator, 1.35 * (off.sliding.EAct - off.sliding.ESurcharge) + 1.5 * off.sliding.ESurcharge - 0.7 * off.sliding.EPass),
    'Auflast-Anteil im Nachweis: Q1/Q2 × 1.5, G/G,E × 1.35 (Kippen und Gleiten)'));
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
    // Web: Das Rechteck trägt den Anteil der Auflast K·q·h als eigenen Anteil (Faktor der Auflast im Nachweis)
    checks.push(check(r.ok && c.ep.T === 0 && l2.length === 4, 'Desktop-Startbeispiel der Stützmauer (T = 0): Schicht 2 in Auflast-Anteil, Rechteck, Dreieck, Kohäsion geteilt'));
    checks.push(check(near(by('rect').F + by('surcharge').F, 57.73, 0.02) && near(by('surcharge').F, 0.251 * 10 * 2, 1e-9) && near(by('tri').F, 10.04, 0.02) && near(by('cohesion').F, 20.04, 0.02),
      'Referenz Kohäsion: E_Rechteck 57.73 (davon Auflast 0.251·10·2), E_Dreieck 10.04, E_c 20.04 kN/m'));
    checks.push(check(near(by('rect').F + by('surcharge').F + by('tri').F - by('cohesion').F, 47.73, 0.02) && by('cohesion').resisting && by('cohesion').tStart === 0, 'netto 47.73 kN/m; Kohäsion haltend gebucht, Druck ab Oberkante'));
    const actGross = r.pressures.filter((p) => p.side === 'active' && p.type !== 'cohesion').reduce((s, p) => s + p.F, 0);
    checks.push(check(near(actGross - r.sliding.ECoh, 173.67, 0.02) && near(r.sliding.EActNet, 173.67, 0.02), 'Prüfung 2025: E_ah,korr = 173.67 kN/m'));
    checks.push(check(near(wallSlidingValues({ N: 1, EAct: 57.73 + 10.04, ECoh: 20.04, EPass: 0, phi: 30, cDotL: 0 }).denominator, 64.44, 0.02), 'Referenz: Kohäsion vor γ_E abgezogen, 1.35·47.73 = 64.44'));
    checks.push(check(near(r.tipping.MdriveDesign, 1.35 * (r.tipping.earthRaw - r.tipping.cohesionRaw) + 1.5 * r.tipping.surchargeRaw) && r.tipping.cohesionRaw > 0 && r.tipping.surchargeRaw > 0
      && near(r.tipping.earthRaw + r.tipping.surchargeRaw, r.tipping.driveRaw) && r.moments.rows.some((row) => row.use === 'cohesion'),
    'Kippen: Kohäsionsmoment vom Erddruck aus dem Boden abgezogen (× γ_E), Auflast-Anteil × 1.5, haltende Seite ohne Kohäsion'));
    // Kohäsion grösser als der Bodenanteil: der Rest mindert den Auflast-Anteil, nie das Wasser
    const big = wallTippingValues({ stabRaw: 100, passiveRaw: 0, driveRaw: 60 + 40 + 30, surchargeRaw: 40, waterRaw: 30, cohesionRaw: 75 });
    checks.push(check(near(big.earthNetRaw, 0) && near(big.surchargeNetRaw, 25) && near(big.MdriveDesign, 1.5 * 25 + 1.05 * 30),
      'Kohäsion 75 > Bodenanteil 60: Rest 15 mindert die Auflast (40 → 25), das Wasser bleibt'));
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
    const mSum = mRows.reduce((s, p) => s + p.F, 0);
    const mQ = mRows.find((p) => p.type === 'surcharge');
    checks.push(check(mPart.governs === 'min' && mRows.length === 3 && mRows.every((p) => p.source === 'min') && near(mSum, mPart.min.E) && mQ && near(mQ.F, 0.2 * 10 * 2) && hasCode(mr.warnings, 'wallMinPressureGoverns'),
      'Mindesterddruck massgebend: Kippen/Gleiten mit E_min (Auflast-Anteil K_min·q·h), ohne Kohäsion, mit Hinweis'));
    const dr = run(mc, { minPressure: false });
    checks.push(check(dr.pressures.filter((p) => p.side === 'active' && p.nr === 2).length === 4 && near(dr.sliding.EActNet, 173.67, 0.02) && !hasCode(dr.warnings, 'wallMinPressureGoverns'), 'Option minPressure: false rechnet wie der Desktop (Kohäsions-Split)'));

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
    const sole = (hW, hFM, continueLast = true, extra = {}) => run(wallCase({ H: (hW + hFM) / 100, layers: two, continueLast, wall: { ...RECT, hW, hFM, hFL: hFM, hFR: hFM, ...extra } }));
    let r = sole(100, 50);
    checks.push(check(r.ok && r.sliding.sole.phi === 35 && r.sliding.sole.c === 12 && r.sliding.sole.nr === 2, 'Referenz Sohlschicht: UK 1.5 m in Schicht 2 → φ 35°, c 12'));
    // Abweichung vom Desktop: c in der Sohle nur mit dem Haken wall.slidingCohesion (Standard aus: nur Reibung)
    checks.push(check(!r.sliding.cohesionUsed && r.sliding.cDotL === 0 && r.sliding.Rcohesion === 0 && near(r.sliding.numerator, r.sliding.Rfriction) && near(r.sliding.tanPhi, Math.tan((35 * Math.PI) / 180)),
      'Standard: Gleitwiderstand nur aus Reibung (c der Sohle nicht angesetzt), tan φ der Sohlschicht'));
    const rc = sole(100, 50, true, { slidingCohesion: true });
    checks.push(check(rc.sliding.cohesionUsed && near(rc.sliding.cDotL, (12 / 1.5) * 3.5) && near(rc.sliding.numerator - r.sliding.numerator, 28) && rc.sliding.F > r.sliding.F,
      'mit Haken „Kohäsion beim Gleiten“: zusätzlich c/γ_c · b = 12/1.5 · 3.5 = 28'));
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
      const ep = mod.computeEarthPressure(model, wallEarthPressureOptions(model));
      const r = collect(computeWall(model, ep));
      checks.push(check(ep && near(ep.T, wallEmbedment(model), 1e-9), 'computeEarthPressure übernimmt T = wallEmbedment(model)'));
      const plane = wallPressurePlane(model);
      checks.push(check(plane.heel && near(ep.activeTop, -plane.raise, 1e-12) && near(ep.active.parts[0].top, -plane.raise, 1e-12) && ep.alpha === 0 && r.pressurePlane.matches && !hasCode(r.warnings, 'wallPlaneMismatch'),
        'Erddruck auf der Ebene durch das Fersenende: oberste Schicht ab z = −Δh, α = 0'));
      const old = collect(computeWall(model, mod.computeEarthPressure(model, { T: wallEmbedment(model) })));
      checks.push(check(hasCode(old.warnings, 'wallPlaneMismatch') && old.pressurePlane.matches === false, 'Erddruck am Wandrücken statt auf der Ebene: Hinweis wallPlaneMismatch'));
      checks.push(check(r.ok && Number.isFinite(r.tipping.S) && Number.isFinite(r.sliding.F) && r.soilPressure.valid, `Startbeispiel mit echtem Erddruck: S_K = ${r.tipping ? r.tipping.S.toFixed(2) : '–'}, F_G = ${r.sliding ? r.sliding.F.toFixed(2) : '–'}`));
      const noMin = ep.active.parts.every((p) => p.governs !== 'min');
      if (noMin) {
        const netActive = r.pressures.filter((p) => p.side === 'active').reduce((s, p) => s + (p.resisting ? -p.F : p.F), 0);
        checks.push(check(near(netActive, ep.active.E, 1e-6), 'Σ aktive Druckanteile = E_ah des Erddruck-Moduls'));
      }
      checks.push(check(r.pressures.every((p) => Number.isFinite(p.F) && Number.isFinite(p.M)), 'alle Druckanteile endlich'));
      const wm = defaultModel();
      Object.assign(wm, { mode: 'wall', gws: 4 });
      const wep = mod.computeEarthPressure(wm, wallEarthPressureOptions(wm));
      const wr = collect(computeWall(wm, wep));
      checks.push(check(wr.ok && wr.pressures.some((p) => p.type === 'water'), 'mit GWS: Wasser als treibender Anteil'));
    }
    groups.push({ title: 'Stützmauer mit echtem Erddruck-Modul', checks });
  }

  // ---------- Ebene durch das Fersenende gegen eine Handrechnung (eigene Werte) ----------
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
      const RAD = Math.PI / 180;
      const r3 = (x) => Math.round(x * 1000) / 1000;
      // Coulomb, lotrechte Ebene (α = 0), horizontaler Beiwert K_a·cos δ
      const kah = (phi, beta, ratio) => {
        const p = phi * RAD;
        const b = beta * RAD;
        const d = ratio * phi * RAD;
        const root = Math.sqrt((Math.sin(p + d) * Math.sin(p - b)) / (Math.cos(d) * Math.cos(b)));
        return Math.cos(p) ** 2 / (1 + root) ** 2;
      };
      const make = ({ beta, q, qCategory = 'Q1', layers, wall }) => {
        const m = emptyModel();
        Object.assign(m, { mode: 'wall', H: (wall.hW + wall.hFM) / 100, q, qCategory, beta, alpha: 0, delta: '2/3', continueLast: true, minPressure: false });
        m.layers = layers.map((l, i) => ({ id: i + 1, side: 'active', h: l.h, gamma: l.gamma, phi: l.phi, c: 0, ME: null }));
        m.wall = { ...defaultWall(m.H), crown: 0, axis: 'toeL', ...wall };
        const e = mod.computeEarthPressure(m, wallEarthPressureOptions(m));
        return { m, e, r: collect(computeWall(m, e)) };
      };
      // Fall 1: eine Schicht, Gelände 12° ansteigend, keine Auflast
      const geo = { bL: 70, bW: 45, bWtop: 45, bR: 160, hFL: 55, hFM: 55, hFR: 55, hW: 310 };
      const one = make({ beta: 12, q: 0, layers: [{ h: 10, gamma: 19.5, phi: 31 }], wall: geo });
      const D = 3.65;
      const dh = 1.6 * Math.tan(12 * RAD);
      const Hp = D + dh;
      const K = r3(kah(31, 12, 2 / 3));
      const E = 0.5 * K * 19.5 * Hp * Hp;
      const M = (E * Hp) / 3;
      const weights = [
        [2.75 * 0.55 * 25, 2.75 / 2], [0.45 * 3.1 * 25, 0.7 + 0.225],
        [1.6 * 3.1 * 19.5, 1.15 + 0.8], [0.5 * 1.6 * dh * 19.5, 1.15 + (2 * 1.6) / 3],
      ];
      const N = weights.reduce((s, w) => s + w[0], 0);
      const Mst = weights.reduce((s, w) => s + w[0] * w[1], 0);
      const FK = (0.9 * Mst) / (1.35 * M);
      const FG = (0.8 * N * Math.tan(31 * RAD)) / 1.2 / (1.35 * E);
      checks.push(check(one.r.ok && near(one.e.active.parts[0].K, K, 1e-12) && near(one.r.sliding.EAct, E, 1e-6) && near(one.r.tipping.driveRaw, M, 1e-6),
        `Erddruck auf der Ebene: Höhe D + b_R·tan β = ${Hp.toFixed(4)} m, E = ½·K·γ·h² = ${E.toFixed(3)} kN/m`));
      checks.push(check(near(one.r.sliding.N, N, 1e-6) && near(one.r.tipping.stabRaw, Mst, 1e-6), 'Gewichte: Beton, Erde über der Ferse und Geländekeil bis zur Ebene'));
      checks.push(check(near(one.r.tipping.S, FK, 1e-6) && near(one.r.sliding.F, FG, 1e-6), `Handrechnung F_K = ${FK.toFixed(3)}, F_G = ${FG.toFixed(3)}`));
      const xR = (Mst - M) / N;
      checks.push(check(near(one.r.soilPressure.xR, xR, 1e-6) && near(one.r.soilPressure.e, Math.abs(2.75 / 2 - xR), 1e-6), 'Sohldruck mit dem Erddruck auf der Ebene: x_R = (ΣG·x − E·h)/N'));

      // Fall 2: zwei Schichten, β in beiden, veränderliche Auflast 8 kN/m² (× 1.5)
      const two = make({ beta: 9, q: 8, layers: [{ h: 1.3, gamma: 18.5, phi: 28 }, { h: 10, gamma: 21.5, phi: 34 }], wall: geo });
      const dh2 = 1.6 * Math.tan(9 * RAD);
      const h1 = 1.3 + dh2;
      const h2 = D - 1.3;
      const K1 = r3(kah(28, 9, 2 / 3));
      const K2 = r3(kah(34, 9, 2 / 3));
      const s1 = 18.5 * h1;
      const top2 = D - 1.3; // Hebel der Schichtgrenze über der Sohle
      const parts = [
        { F: K1 * 8 * h1, lever: top2 + h1 / 2, q: true }, { F: 0.5 * K1 * s1 * h1, lever: top2 + h1 / 3 },
        { F: K2 * 8 * h2, lever: h2 / 2, q: true }, { F: K2 * s1 * h2, lever: h2 / 2 }, { F: 0.5 * K2 * 21.5 * h2 * h2, lever: h2 / 3 },
      ];
      const Mq = parts.filter((p) => p.q).reduce((s, p) => s + p.F * p.lever, 0);
      const Me = parts.filter((p) => !p.q).reduce((s, p) => s + p.F * p.lever, 0);
      const Eq = parts.filter((p) => p.q).reduce((s, p) => s + p.F, 0);
      const Ee = parts.filter((p) => !p.q).reduce((s, p) => s + p.F, 0);
      checks.push(check(two.r.ok && near(two.r.tipping.surchargeRaw, Mq, 1e-6) && near(two.r.tipping.earthRaw, Me, 1e-6) && near(two.r.sliding.ESurcharge, Eq, 1e-6) && near(two.r.sliding.EAct, Eq + Ee, 1e-6),
        'zwei Schichten auf der Ebene: Schicht 1 um Δh dicker, Auflast-Anteile K·q·h getrennt'));
      checks.push(check(near(two.r.tipping.MdriveDesign, 1.35 * Me + 1.5 * Mq, 1e-6) && near(two.r.sliding.denominator, 1.35 * Ee + 1.5 * Eq, 1e-6),
        'Nachweis: Boden × 1.35, Auflast × 1.5'));
      // Ohne Ferse bleibt der Wandrücken die Ebene (mit α), ohne Geländeanstieg
      const noHeel = make({ beta: 12, q: 0, layers: [{ h: 10, gamma: 19.5, phi: 31 }], wall: { ...geo, bR: 0, bL: 230 } });
      checks.push(check(noHeel.r.ok && !noHeel.r.pressurePlane.heel && noHeel.r.pressurePlane.raise === 0 && noHeel.e.activeTop === 0, 'ohne Ferse (b_R = 0): Erddruck am Wandrücken'));
      // Fallendes Gelände: Ebene niedriger, Erde über der Ferse nur bis zum Gelände
      const down = make({ beta: -8, q: 0, layers: [{ h: 10, gamma: 19.5, phi: 31 }], wall: geo });
      const dd = 1.6 * Math.tan(-8 * RAD);
      checks.push(check(down.r.ok && near(down.r.pressurePlane.raise, dd, 1e-6) && near(down.e.active.parts[0].top, -dd, 1e-6)
        && near(down.r.earthLoads.active.G, (1.6 * 3.1 + 0.5 * 1.6 * dd) * 19.5, 1e-6),
      'fallendes Gelände (β < 0): Ebene um 1.6·tan 8° niedriger, Erde über der Ferse ohne den fehlenden Keil'));

      // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erddruck am Wandrücken bis D, Erde über der Ferse ohne Keil
      const back = make({ beta: 12, q: 0, layers: [{ h: 10, gamma: 19.5, phi: 31 }], wall: { ...geo, pressureOn: 'back' } });
      const Eb = 0.5 * K * 19.5 * D * D;
      const Mb = (Eb * D) / 3;
      const wb = weights.slice(0, 3);
      const Nb = wb.reduce((s, w) => s + w[0], 0);
      const Mstb = wb.reduce((s, w) => s + w[0] * w[1], 0);
      const pb = back.r.pressurePlane;
      checks.push(check(back.r.ok && pb.route === 'back' && !pb.heel && pb.heelPossible && pb.raise === 0 && pb.alpha === 0 && back.e.activeTop === 0
        && back.r.pressurePlane.matches && !hasCode(back.r.warnings, 'wallPlaneMismatch'),
      'Wandrücken: Ebene = Wandrücken, oberste Schicht ab z = 0, Erddruck passt zur Wahl'));
      checks.push(check(near(back.r.sliding.EAct, Eb, 1e-6) && near(back.r.tipping.driveRaw, Mb, 1e-6),
        `Wandrücken: E = ½·K·γ·D² = ${Eb.toFixed(3)} kN/m mit D = ${D} m, Hebel D/3`));
      checks.push(check(!back.r.earthLoads.terrainWedge && back.r.earthLoads.betaActive === 0 && near(back.r.sliding.N, Nb, 1e-6) && near(back.r.tipping.stabRaw, Mstb, 1e-6),
        'Wandrücken: Gewichte ohne den Erdkeil über OK Gelände an der Wand'));
      const FKb = (0.9 * Mstb) / (1.35 * Mb);
      const FGb = (0.8 * Nb * Math.tan(31 * RAD)) / 1.2 / (1.35 * Eb);
      checks.push(check(near(back.r.tipping.S, FKb, 1e-6) && near(back.r.sliding.F, FGb, 1e-6), `Wandrücken, Handrechnung F_K = ${FKb.toFixed(3)}, F_G = ${FGb.toFixed(3)}`));
      checks.push(check(back.r.pressures.filter((p) => p.side === 'active' && p.lever >= 0.55 - 1e-9).every((p) => near(p.x, 1.15, 1e-9)),
        'Wandrücken: Erddruck greift über dem Fundament am Wandrücken an (x = b_L + b_W)'));
      // Wahl „Wandrücken“ ohne Ferse ist dasselbe wie die Ebene ohne Ferse
      const noHeelBack = make({ beta: 12, q: 0, layers: [{ h: 10, gamma: 19.5, phi: 31 }], wall: { ...geo, bR: 0, bL: 230, pressureOn: 'back' } });
      checks.push(check(noHeelBack.r.ok && !noHeelBack.r.pressurePlane.heelPossible && near(noHeelBack.r.tipping.S, noHeel.r.tipping.S, 1e-12) && near(noHeelBack.r.sliding.F, noHeel.r.sliding.F, 1e-12),
        'ohne Ferse: Wandrücken und Ebene durch das Fersenende rechnen gleich'));
      // Die übrigen Regeln gelten auch am Wandrücken: Auflast × 1.5, β in beiden Schichten, Kohäsion nur mit Haken
      const twoBack = make({ beta: 9, q: 8, layers: [{ h: 1.3, gamma: 18.5, phi: 28 }, { h: 10, gamma: 21.5, phi: 34 }], wall: { ...geo, pressureOn: 'back' } });
      const hb2 = D - 1.3;
      const sb1 = 18.5 * 1.3;
      const partsBack = [
        { F: K1 * 8 * 1.3, lever: hb2 + 1.3 / 2, q: true }, { F: 0.5 * K1 * sb1 * 1.3, lever: hb2 + 1.3 / 3 },
        { F: K2 * 8 * hb2, lever: hb2 / 2, q: true }, { F: K2 * sb1 * hb2, lever: hb2 / 2 }, { F: 0.5 * K2 * 21.5 * hb2 * hb2, lever: hb2 / 3 },
      ];
      const Mqb = partsBack.filter((p) => p.q).reduce((s, p) => s + p.F * p.lever, 0);
      const Meb = partsBack.filter((p) => !p.q).reduce((s, p) => s + p.F * p.lever, 0);
      const Eqb = partsBack.filter((p) => p.q).reduce((s, p) => s + p.F, 0);
      const Eeb = partsBack.filter((p) => !p.q).reduce((s, p) => s + p.F, 0);
      checks.push(check(twoBack.r.ok && near(twoBack.e.active.parts[1].K, K2, 1e-12) && near(twoBack.r.tipping.MdriveDesign, 1.35 * Meb + 1.5 * Mqb, 1e-6)
        && near(twoBack.r.sliding.denominator, 1.35 * Eeb + 1.5 * Eqb, 1e-6),
      'Wandrücken, zwei Schichten: β auch in Schicht 2, Boden × 1.35, Auflast × 1.5'));
    }
    groups.push({ title: 'Stützmauer: Erddruck auf der Ebene durch das Fersenende (Handrechnung)', checks });
  }

  // ---------- Neue Formen: schräge Krone, geneigte Sohle, Schubnocke (Handrechnung mit dem echten Erddruck) ----------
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
      const RAD = Math.PI / 180;
      // Fundament 250 × 50 cm, Wand 40 × 300 cm, Sporn 60, Ferse 150; D = H = 3.50 m (T = 0)
      const G1 = { bL: 60, bW: 40, bWtop: 40, bR: 150, hFL: 50, hFM: 50, hFR: 50, hW: 300 };
      const make = (wall = {}, top = {}) => {
        const m = emptyModel();
        Object.assign(m, { mode: 'wall', H: 3.5, q: 0, beta: 0, alpha: 0, delta: '2/3', continueLast: true, minPressure: false, ...top });
        m.layers = [{ id: 1, side: 'active', h: 12, gamma: 20, phi: 30, c: 0, ME: 40 }];
        m.wall = { ...defaultWall(m.H), crown: 0, axis: 'toeL', ...G1, ...wall };
        const o = wallEarthPressureOptions(m);
        const e = mod.computeEarthPressure(m, o);
        return { m, o, e, r: collect(computeWall(m, e)) };
      };
      const tan30 = Math.tan(30 * RAD);
      const base = make();
      const K = base.e.active.parts[0].K;

      // --- Standard = heutige Form: Felder 0 bzw. fehlend ändern nichts
      const bare = make();
      for (const key of ['crownDrop', 'soleAngle', 'keyX', 'keyB', 'keyT']) delete bare.m.wall[key];
      const bareR = computeWall(bare.m, mod.computeEarthPressure(bare.m, wallEarthPressureOptions(bare.m)));
      const same = (a, b) => JSON.stringify([a.tipping, a.sliding, a.soilPressure, a.bodies, a.pressures]) === JSON.stringify([b.tipping, b.sliding, b.soilPressure, b.bodies, b.pressures]);
      checks.push(check(base.r.ok && bareR.ok && same(base.r, bareR) && base.o.activeBottom === undefined && base.o.passiveBottom === undefined,
        'Standard (alle neuen Felder 0) = Modell ohne die Felder: Ergebnis bis aufs letzte Bit gleich, keine neuen Erddruck-Optionen'));
      const E0 = 0.5 * K * 20 * 3.5 * 3.5;
      const V0 = 25 * (2.5 * 0.5 + 0.4 * 3) + 1.5 * 3 * 20;
      const Mst0 = 25 * (1.25 * 1.25 + 1.2 * 0.8) + 90 * 1.75;
      checks.push(check(near(base.r.sliding.F, (0.8 * V0 * tan30) / 1.2 / (1.35 * E0), 1e-9) && near(base.r.tipping.S, (0.9 * Mst0) / (1.35 * E0 * 3.5 / 3), 1e-9)
        && base.r.sliding.inclined === false && base.r.sliding.Nnormal === base.r.sliding.N && base.r.sliding.Td === base.r.sliding.denominator
        && base.r.soilPressure.b === 2.5 && base.r.soilPressure.N === V0 && base.r.geometry.bSlope === 2.5 && base.r.geometry.special === false,
      `Sohle 0°: F_G = 0.8·N·tan φ/γ_φ / (γ_E·E) = ${base.r.sliding.F.toFixed(3)} wie bisher, N′ = N, T_d = H_d, b′ = b`));
      const zeroKey = make({ keyX: 60, keyB: 40, keyT: 0 });
      checks.push(check(zeroKey.r.ok && same(zeroKey.r, base.r) && zeroKey.r.geometry.key === null && zeroKey.r.bodies.key === null && zeroKey.o.passiveBottom === undefined,
        'Nocke mit Tiefe 0 = keine Nocke: Ergebnis exakt wie bisher'));

      // --- Geneigte Sohle 10° (Handrechnung)
      const s10 = make({ soleAngle: 10 });
      const t = Math.tan(10 * RAD);
      const c = Math.cos(10 * RAD);
      const s = Math.sin(10 * RAD);
      const drop = 2.5 * t;
      const h = 3.5 + drop; // Erddruck aktiv bis zur Fersenunterkante
      const E = 0.5 * K * 20 * h * h;
      const yE = 3.5 - (2 * h) / 3; // Hebel ab der unteren Spornecke
      const AF = 2.5 * 0.5 + 0.5 * 2.5 * drop; // Rechteck + Keil unter der Sohlenlinie
      const Gc = 25 * (AF + 1.2);
      const V = Gc + 90;
      const Mst = 25 * (1.25 * 1.25 + 1.25 * drop * (5 / 3) + 1.2 * 0.8) + 90 * 1.75;
      const g10 = s10.r.geometry;
      checks.push(check(s10.r.ok && near(g10.drop, drop, 1e-9) && near(g10.bSlope, 2.5 / c, 1e-9) && near(g10.footing[5].y, -drop, 1e-9) && g10.footing[0].x === 0 && g10.footing[0].y === 0
        && near(g10.y.heelBase, -drop, 1e-9) && g10.special && !g10.rectangles && g10.D === 3.5,
      `Geneigte Sohle 10°: Spornspitze bleibt Ursprung, Ferse ${drop.toFixed(3)} m tiefer, b′ = b/cos α_s = ${(2.5 / c).toFixed(3)} m`));
      checks.push(check(near(s10.o.activeBottom, h, 1e-9) && s10.o.passiveBottom === undefined && near(s10.e.bottomActive, h, 1e-9) && s10.e.T === 0 && near(s10.r.pressurePlane.height, h, 1e-9)
        && near(s10.r.sliding.EAct, E, 1e-6), `Erddruck aktiv bis zur Fersenunterkante: h = D + b·tan α_s = ${h.toFixed(3)} m, E = ${E.toFixed(2)} kN/m`));
      checks.push(check(near(s10.r.bodies.footing.A, AF, 1e-9) && near(s10.r.bodies.total.G, Gc, 1e-6) && near(s10.r.tipping.stabRaw, Mst, 1e-6) && near(s10.r.sliding.N, V, 1e-6),
        'Gewicht: Fundament mit dem Betonkeil unter der Sohlenlinie (Schwerpunkt des Keils auf 2/3·b)'));
      const FK = (0.9 * Mst) / (1.35 * E * yE);
      checks.push(check(near(s10.r.tipping.driveRaw, E * yE, 1e-6) && near(s10.r.tipping.S, FK, 1e-6) && s10.r.axis.y === 0,
        `Kippen um die untere Spornecke: Hebel von E = D − ⅔·h = ${yE.toFixed(3)} m, F_K = ${FK.toFixed(3)}`));
      const Hd = 1.35 * E;
      const Nn = V * c + Hd * s;
      const Td = Hd * c - V * s;
      const FG = (0.8 * Nn * tan30) / 1.2 / Td;
      const sl = s10.r.sliding;
      checks.push(check(sl.inclined && near(sl.Hd, Hd, 1e-6) && near(sl.Nnormal, Nn, 1e-6) && near(sl.Td, Td, 1e-6) && near(sl.denominator, Td, 1e-6) && near(sl.F, FG, 1e-6) && near(sl.L, 2.5 / c, 1e-9),
        `Gleiten in der schiefen Fuge: N′ = V·cos + H_d·sin = ${Nn.toFixed(2)}, T_d = H_d·cos − V·sin = ${Td.toFixed(2)}, F_G = ${FG.toFixed(3)}`));
      const NnK = V * c + E * s;
      const bS = 2.5 / c;
      const xR = (Mst - E * yE) / NnK;
      const e = Math.abs(bS / 2 - xR);
      const sp10 = s10.r.soilPressure;
      checks.push(check(sp10.inclined && near(sp10.b, bS, 1e-9) && near(sp10.bHorizontal, 2.5, 1e-12) && near(sp10.V, V, 1e-6) && near(sp10.H, E, 1e-6) && near(sp10.N, NnK, 1e-6)
        && near(sp10.xR, xR, 1e-6) && near(sp10.e, e, 1e-6) && near(sp10.kern, bS / 6, 1e-9) && near(sp10.sigmaMean, NnK / bS, 1e-6)
        && (e <= bS / 6 ? near(sp10.sigmaMax, (NnK / bS) * (1 + (6 * e) / bS), 1e-6) : near(sp10.sigmaMax, (2 * NnK) / (3 * (bS / 2 - e)), 1e-6)),
      `Sohldruck auf b′: N′ = V·cos + H·sin = ${NnK.toFixed(2)} kN/m, x_R = ${xR.toFixed(3)} m entlang der Sohle, e = ${e.toFixed(3)} m`));
      // kleine Neigung: plausibel und stetig
      const s0 = base.r.sliding.F;
      const s1 = make({ soleAngle: 0.01 }).r;
      const s5 = make({ soleAngle: 5 }).r;
      checks.push(check(near(s1.sliding.F, s0, 2e-3 * s0) && s1.sliding.F > s0 && s5.sliding.F > s1.sliding.F && s10.r.sliding.F > s5.sliding.F,
        `kleine Neigung plausibel: F_G wächst stetig (0° ${s0.toFixed(3)} → 0.01° ${s1.sliding.F.toFixed(3)} → 5° ${s5.sliding.F.toFixed(3)} → 10° ${s10.r.sliding.F.toFixed(3)})`));
      checks.push(check(near(s1.soilPressure.sigmaMax, base.r.soilPressure.sigmaMax, 2e-3 * base.r.soilPressure.sigmaMax) && near(s1.tipping.S, base.r.tipping.S, 2e-3 * base.r.tipping.S),
        'kleine Neigung plausibel: Kippen und Sohldruck gehen stetig in die ebene Sohle über'));
      // Kippachse an der Ferse: die Achse liegt auf der Sohle, Hebel ab der Achshöhe
      const heel = make({ soleAngle: 10, axis: 'heelR' });
      checks.push(check(heel.r.ok && near(heel.r.axis.y, -drop, 1e-9) && heel.r.pressures.every((p) => near(p.lever, p.y + drop, 1e-9)) && near(heel.r.soilPressure.xR, xR, 1e-6),
        'Kippachse an der Ferse: Achse um b·tan α_s tiefer, Hebel der waagrechten Kräfte ab der Achshöhe; der Sohldruck bleibt gleich'));
      // Setzung und Sohlschicht in der mittleren Tiefe der Sohle
      const set = make({ soleAngle: 10, influenceDepth: 2, Js: 0.5 });
      checks.push(check(set.r.settlement && near(set.r.settlement.base, 3.5 + drop / 2, 1e-9) && near(set.r.settlement.B, set.r.soilPressure.gaping ? set.r.soilPressure.bContact : bS, 1e-9) && near(set.r.sliding.sole.depth, 3.5 + drop / 2, 1e-9),
        'Setzung und Sohlschicht: mittlere Tiefe der geneigten Sohle, Breite b′'));
      // Wasser: Netto-Wasserdruck reicht bis zur Fersenunterkante
      const wet = make({ soleAngle: 10 }, { gws: 3 });
      const wp = wet.e.water.parts;
      checks.push(check(wet.r.ok && wp.length === 2 && near(wp[1].bottom, h, 1e-8) && near(wp[1].E, 5 * drop, 1e-7), 'Grundwasser: Netto-Wasserdruck unter H bis zur Fersenunterkante'));

      // --- Schubnocke 40 × 50 cm unter der Wand (Handrechnung); passives Profil aus dem aktiven
      const key = make({ keyX: 60, keyB: 40, keyT: 50 }, { passiveFromActive: true });
      const Kp = key.e.passive && key.e.passive.parts[0].K;
      const Ep = 0.5 * Kp * 20 * 0.5 * 0.5; // von der Sohle (H = D) bis zur Nockenunterkante
      const Vk = V0 + 25 * 0.4 * 0.5;
      const Mstk = Mst0 + 25 * 0.4 * 0.5 * 0.8;
      const kg = key.r.geometry.key;
      checks.push(check(key.r.ok && kg && near(kg.x, 0.6, 1e-12) && near(kg.b, 0.4, 1e-12) && near(kg.t, 0.5, 1e-12) && near(key.r.geometry.y.keyBase, -0.5, 1e-12)
        && near(key.r.bodies.key.G, 5, 1e-9) && near(key.r.bodies.key.xs, 0.8, 1e-9) && near(key.r.bodies.key.ys, -0.25, 1e-9) && near(key.r.bodies.total.G, Vk - 90, 1e-9),
      'Schubnocke: Rechteck unter der Sohle, Gewicht 0.4·0.5·25 = 5 kN/m zählt zur Mauer'));
      checks.push(check(near(key.o.passiveBottom, 4, 1e-9) && key.o.activeBottom === undefined && near(key.e.bottomPassive, 4, 1e-9) && near(key.e.bottomActive, 3.5, 1e-9)
        && near(key.r.sliding.EPass, Ep, 1e-6) && near(key.r.sliding.key.depth, 4, 1e-9),
      `Erdwiderstand bis zur Nockenunterkante: E_p = ½·K_p·γ·t² = ${Ep.toFixed(2)} kN/m, aktiv unverändert bis zur Sohle`));
      const FGk = (0.8 * Vk * tan30) / 1.2 / (1.35 * E0 - 0.7 * Ep);
      checks.push(check(near(key.r.sliding.N, Vk, 1e-6) && near(key.r.sliding.F, FGk, 1e-6) && key.r.sliding.F > base.r.sliding.F,
        `Gleiten mit Nocke: Reibung N·tan φ in der Sohle wie bisher, H_d = γ_E·E − 0.7·E_p, F_G = ${FGk.toFixed(3)} (ohne Nocke ${base.r.sliding.F.toFixed(3)})`));
      const FKk = (0.9 * Mstk) / (1.35 * E0 * 3.5 / 3);
      checks.push(check(key.r.moments.signed && key.r.tipping.passiveRaw === 0 && near(key.r.tipping.S, FKk, 1e-6),
        'Kippen mit Nocke: der Erdwiderstand unter der Kippachse hält nicht (Hebel negativ, nicht angesetzt)'));
      const xRk = (Mstk - E0 * 3.5 / 3 - Ep / 3) / Vk;
      checks.push(check(near(key.r.soilPressure.b, 2.5, 1e-12) && near(key.r.soilPressure.N, Vk, 1e-6) && near(key.r.soilPressure.xR, xRk, 1e-6),
        'Sohldruck mit Nocke: in der Sohle ohne die Nocke (b unverändert), Momente um die Spornecke mit dem Erdwiderstand'));
      // Nocke und geneigte Sohle zusammen: Unterseite parallel zur Sohle, Unterkante vorn = x·tan α_s + t
      const both = make({ soleAngle: 10, keyX: 60, keyB: 40, keyT: 50 }, { passiveFromActive: true });
      checks.push(check(both.r.ok && near(both.r.geometry.key.low, 0.6 * t + 0.5, 1e-9) && near(both.o.passiveBottom, 3.5 + 0.6 * t + 0.5, 1e-9) && near(both.o.activeBottom, h, 1e-9)
        && near(both.r.bodies.key.A, 0.2, 1e-9) && near(both.r.geometry.y.low, -(1.0 * t + 0.5), 1e-9),
      'Nocke unter geneigter Sohle: Parallelogramm 0.4 × 0.5 m, Erdwiderstand bis zur vorderen Unterkante'));

      // --- Schräge Mauerkrone
      const cd = make({ crownDrop: 20 });
      const Aw = 1.2 - 0.04;
      const xw = (1.12 * 0.8 + 0.04 * ((0.6 + 1 + 1) / 3)) / Aw;
      const yw = (1.12 * (0.5 + 1.4) + 0.04 * ((3.3 + 3.3 + 3.5) / 3)) / Aw;
      checks.push(check(cd.r.ok && near(cd.r.bodies.wall.A, Aw, 1e-9) && near(cd.r.bodies.wall.xs, xw, 1e-9) && near(cd.r.bodies.wall.ys, yw, 1e-9)
        && near(cd.r.geometry.wallTop.left.y, 3.3, 1e-9) && near(cd.r.geometry.wallTop.right.y, 3.5, 1e-9) && near(cd.r.geometry.y.wallTopFront, 3.3, 1e-9) && !cd.r.geometry.rectangles,
      `Schräge Krone, vorn 20 cm tiefer: A_W = 1.20 − ½·0.40·0.20 = ${Aw.toFixed(2)} m², Schwerpunkt aus Rechteck + Dreieck`));
      const cu = make({ crownDrop: -20 });
      checks.push(check(cu.r.ok && near(cu.r.bodies.wall.A, 1.24, 1e-9) && near(cu.r.geometry.wallTop.left.y, 3.7, 1e-9) && cu.r.bodies.wall.xs < 0.8 && near(cu.r.sliding.EAct, base.r.sliding.EAct, 1e-12),
        'Schräge Krone, vorn 20 cm höher: A_W = 1.24 m², Schwerpunkt wandert zur Luftseite; der Erddruck bleibt'));
      const cdCrown = make({ crownDrop: 20, crown: 30 });
      checks.push(check(cdCrown.r.ok && near(cdCrown.r.geometry.wallTop.right.y, 3.8, 1e-9) && near(cdCrown.r.geometry.terrainAtWall.right.y, 3.5, 1e-9) && near(cdCrown.r.geometry.terrainAtWall.left.y, 3.5, 1e-9),
        'Schräge Krone mit Überstand: ü gilt an der Erdseite, das Gelände bleibt auf h_W'));

      // --- Prüfungen
      const bad = (wall, code, field) => {
        const r = make(wall).r;
        return !r.ok && r.errors.some((item) => item.code === code && item.field === field) && r.tipping === null;
      };
      checks.push(check(bad({ soleAngle: -2 }, 'wallSoleAngleInvalid', 'wall.soleAngle') && bad({ soleAngle: 25 }, 'wallSoleAngleInvalid', 'wall.soleAngle') && make({ soleAngle: 20 }).r.ok,
        'Sohlenneigung: 0 … 20° gültig, negativ und darüber ein Fehler am Feld'));
      checks.push(check(bad({ crownDrop: 300 }, 'wallCrownDropTooLarge', 'wall.crownDrop') && bad({ crownDrop: NaN }, 'wallShapeValueInvalid', 'wall.crownDrop') && make({ crownDrop: 299 }).r.ok,
        'Schräge Krone: Gefälle kleiner als die Wandhöhe'));
      checks.push(check(bad({ keyT: 50, keyB: 0 }, 'wallKeyWidthZero', 'wall.keyB') && bad({ keyT: 50, keyB: 40, keyX: 220 }, 'wallKeyOutsideBase', 'wall.keyX')
        && bad({ keyT: -5 }, 'wallValueNegative', 'wall.keyT') && make({ keyT: 50, keyB: 40, keyX: 210 }).r.ok,
      'Schubnocke: Breite > 0, ganz unter der Sohle, keine negativen Masse'));
    }
    groups.push({ title: 'Stützmauer: schräge Krone, geneigte Sohle, Schubnocke (Handrechnung)', checks });
  }

  // ---------- Meldungen ----------
  {
    const checks = [];
    const samples =[{}, { field: 'bW', layer: 2, depth: 3.5, H: 3, value: 1.2, expected: 1.5, from: 'toeL', to: 'wallL', side: 'active' }];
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
