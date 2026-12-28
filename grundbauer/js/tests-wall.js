// Tests für die Stützmauer (retaining-wall.js) und ihre Meldungen (messages-wall.js).
// Der Erddruck kommt hier aus kleinen Fixtures nach dem Schema EP (docs/web/ARCHITEKTUR.md) mit vorgegebenem K;
// ist web/js/earth-pressure.js vorhanden, rechnet die letzte Gruppe zusätzlich mit dem echten Modul.
// Zahlenwerte der Referenzfälle stammen aus tools/reference_case_checks.js (Rechenergebnisse, keine Tabellen).
import { emptyModel, defaultModel, defaultWall, sanitizeModel } from './model.js';
import {
  computeWall, wallEmbedment, wallBaseDepth, wallAxisWithFallback, wallTippingValues, wallSlidingValues, wallDeepSlidingValues,
  wallSettlementFromProfile, WALL_GAMMA_CONCRETE, WALL_GAMMA_PASSIVE, WALL_GAMMA_G_SLIDING, WALL_GAMMA_E_INF,
  wallPressurePlane, wallEarthPressureOptions, WALL_GAMMA_Q, WALL_GAMMA_G_SURCHARGE, WALL_GAMMA_WATER_TIPPING, WALL_GAMMA_WATER_SLIDING,
} from './retaining-wall.js';
import { MESSAGES } from './messages-wall.js';
import { MESSAGES as ALL_MESSAGES, message } from './messages.js';
import { computeEarthPressure } from './earth-pressure.js';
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

// Senkrechter Erddruck E_av (Entscheide 28.12.2026). Hebt er die Mauer an (Wandrücken überhängend, α > δ), zählt er in jedem
// Nachweis, der damit schlechter wird; drückt er nach unten, bleibt er weg, und σ_max mit E_av steht als Zusatz da.
const RAD = Math.PI / 180;
const eavModel = (patch, wallPatch, layers) => {
  const base = emptyModel();
  return sanitizeModel({ ...base, mode: 'wall', q: 0, gws: null, alpha: 0, beta: 0, ...patch, layers: layers.map((x, id) => ({ id, side: 'active', c: 0, ME: null, ...x })),
    wall: { ...base.wall, axis: 'toeL', crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, ...wallPatch } });
};
const eavRun = (model) => { const ep = computeEarthPressure(model, wallEarthPressureOptions(model)); return { ep, wall: computeWall(model, ep) }; };

// Handrechnung mit eigenen Zahlen
function verticalPressureGroup() {
  const checks = [];
  // Mauer, die sich an den Hang lehnt: H 4 m, D 4.5 m, γ 19, φ 35°, δ 0, α 12°; Fundament 180 × 50 cm, Wand unten 120, oben 60 cm
  const model = eavModel({ H: 4, alpha: 12, delta: '0' }, { pressureOn: 'back', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 120, bWtop: 60, bR: 0 }, [{ h: 9, gamma: 19, phi: 35 }]);
  const { ep, wall } = eavRun(model);
  const tan = Math.tan(12 * RAD);
  const Eh = 0.5 * 19 * ep.active.parts[0].K * 4.5 ** 2;
  const V = -Eh * tan;
  // Dreieck, bei z = 4 m geteilt: oben am Wandrücken im Schwerpunkt z = 4·2/3, unten am Fersenende
  const k = 4 / 4.5;
  const x = k ** 2 * (1.8 + (4 / 3) * tan) + (1 - k ** 2) * 1.8;
  checks.push(check(near(wall.vertical.V, V, 1e-9) && near(wall.vertical.x, x, 1e-9) && wall.vertical.lift, `Überhängend, δ = 0: E_av = −E_ah·tan 12° = ${V.toFixed(3)} kN/m bei x = ${x.toFixed(3)} m, hebt an`));
  // Gewicht: Fundament 1.8 × 0.5 m, Wand als Trapez (Rücken x = 1.8 + y·tan 12°, Breite 1.2 − 0.15·y)
  const G = 25 * (1.8 * 0.5 + ((1.2 + 0.6) / 2) * 4);
  let Mwall = 0;
  for (let i = 0; i < 4000; i += 1) { const y = (i + 0.5) / 1000; const w = 1.2 - 0.15 * y; Mwall += (w * (1.8 + y * tan - w / 2)) / 1000; }
  const Mstb = 25 * (1.8 * 0.5 * 0.9 + Mwall);
  const Mdst = Eh * 1.5;
  const FK = (0.9 * Mstb) / (1.35 * Mdst + 1.35 * Math.abs(V) * x);
  const FG = ((0.8 * G - 1.35 * Math.abs(V)) * Math.tan(35 * RAD)) / 1.2 / (1.35 * Eh);
  checks.push(check(near(wall.tipping.S, FK, 1e-6) && near(wall.tipping.lift.design, 1.35 * Math.abs(V) * x, 1e-9), `Kippen mit 1.35·|M_av|: F_K = ${FK.toFixed(3)} (App ${wall.tipping.S.toFixed(3)})`));
  checks.push(check(near(wall.sliding.F, FG, 1e-9) && wall.sliding.ok === false && wall.sliding.Fwithout > 1, `Gleiten mit V_d − 1.35·|E_av|: F_G = ${FG.toFixed(3)} < 1.0, ohne E_av ${wall.sliding.Fwithout.toFixed(3)} (App ${wall.sliding.F.toFixed(3)})`));
  // Sohldruck: ohne Faktoren, je Satz von Hand. Hier wird e mit E_av kleiner: Es zählt der Satz ohne E_av
  const sigma = (N, M, b) => { const e = Math.abs(b / 2 - M / N); return { e, s: (N / b) * (1 + (6 * e) / b) }; };
  const [s0, s1] = [sigma(G, Mstb - Mdst, 1.8), sigma(G + V, Mstb - Mdst + V * x, 1.8)];
  const eav = wall.soilPressureEav;
  checks.push(check(near(eav.without.sigmaMax, s0.s, 1e-4) && near(eav.with.sigmaMax, s1.s, 1e-4) && s1.e < s0.e && !eav.applied && !eav.larger && wall.soilPressure === eav.without,
    `Sohldruck: ohne E_av ${s0.s.toFixed(2)}, mit E_av ${s1.s.toFixed(2)} kN/m²; der ungünstigere zählt`));

  // Übliche Mauer mit Ferse: E_av drückt nach unten und bleibt in Kippen, Gleiten und Hauptwert weg; σ_max mit E_av ist der Zusatz
  const usual = eavRun(eavModel({ H: 3, delta: '2/3' }, { pressureOn: 'heel', hW: 300, hFL: 40, hFM: 40, hFR: 40, bL: 70, bW: 30, bWtop: 30, bR: 180 }, [{ h: 9, gamma: 21, phi: 30 }]));
  const w = usual.wall;
  const Eu = 0.5 * 21 * usual.ep.active.parts[0].K * 3.4 ** 2;
  const Vu = Eu * Math.tan(20 * RAD);
  const Gu = 25 * (2.8 * 0.4 + 0.3 * 3) + 21 * 1.8 * 3;
  const Mu = 25 * (2.8 * 0.4 * 1.4 + 0.3 * 3 * 0.85) + 21 * 1.8 * 3 * (1 + 1.8 / 2); // Erde: Mitte der Ferse ab der Spornspitze
  const mH = (Eu * 3.4) / 3;
  checks.push(check(near(w.vertical.V, Vu, 1e-9) && near(w.vertical.x, 2.8, 1e-9) && !w.vertical.lift && !w.tipping.lift && !w.sliding.lift, `Übliche Mauer: E_av = ${Vu.toFixed(2)} kN/m nach unten am Fersenende, in Kippen und Gleiten nicht angesetzt`));
  checks.push(check(near(w.tipping.S, (0.9 * Mu) / (1.35 * mH), 1e-9) && near(w.sliding.F, (0.8 * Gu * Math.tan(30 * RAD)) / 1.2 / (1.35 * Eu), 1e-9), `… F_K = ${w.tipping.S.toFixed(3)} und F_G = ${w.sliding.F.toFixed(3)} wie ohne E_av`));
  const [u0, u1] = [sigma(Gu, Mu - mH, 2.8), sigma(Gu + Vu, Mu - mH + Vu * 2.8, 2.8)];
  checks.push(check(near(w.soilPressure.sigmaMax, u0.s, 1e-9) && near(w.soilPressureEav.sigmaMax, u1.s, 1e-9) && w.soilPressureEav.larger && !w.soilPressureEav.applied,
    `… σ_max = ${u0.s.toFixed(2)} kN/m² bleibt der Hauptwert, mit E_av ${u1.s.toFixed(2)} kN/m² als Zusatz`));
  // δ = 0 an der lotrechten Ebene: kein senkrechter Anteil
  const none = eavRun(eavModel({ H: 3, delta: '0' }, { pressureOn: 'heel', hW: 300, hFL: 40, hFM: 40, hFR: 40, bL: 70, bW: 30, bWtop: 30, bR: 180 }, [{ h: 9, gamma: 21, phi: 30 }])).wall;
  checks.push(check((!none.vertical || Math.abs(none.vertical.V) < 1e-12) && !(none.soilPressureEav && none.soilPressureEav.larger), 'δ = 0 an der lotrechten Ebene: kein E_av, kein Zusatz'));
  return { title: 'Stützmauer: senkrechter Erddruck E_av (Entscheide 28.12.2026, Handrechnung)', checks };
}

// Handrechnung zum Gleiten: Fugen unter der Nocke, gedrückte Breite b_c mit Kohäsion, Rest der Kohäsion
function verticalPressureJoints() {
  const checks = [];
  const tan = (deg) => Math.tan(deg * RAD);
  // Nocke 40 × 45 cm, 50 cm hinter der Spornspitze: γ 20, φ 32°, δ 0, α 15°, D 4.1 m, z_UK 4.55 m
  const { ep, wall } = eavRun(eavModel({ H: 3.6, alpha: 15, delta: '0' }, { pressureOn: 'back', hW: 360, hFL: 50, hFM: 50, hFR: 50, bL: 80, bW: 130, bWtop: 50, bR: 0, keyX: 50, keyB: 40, keyT: 45 }, [{ h: 12, gamma: 20, phi: 32 }]));
  const K = ep.active.parts[0].K;
  const force = (z) => 0.5 * 20 * K * z ** 2; // E_ah bis zur Tiefe z
  const { sliding: s } = wall;
  const [deep, level] = [s.deep, s.level];
  const psi = Math.atan(0.45 / 0.5);
  const Vd = 0.8 * (s.N + 20 * 0.5 * 0.5 * 0.45) - 1.35 * force(4.1) * tan(15);
  const Nd = Vd * Math.cos(psi) + deep.H * Math.sin(psi);
  const Td = deep.Hd * Math.cos(psi) - Vd * Math.sin(psi);
  checks.push(check(s.lift && !deep.skipped && near(deep.H, force(4.1), 1e-9) && near(deep.Hd, 1.35 * force(4.1), 1e-9) && near(deep.N, Nd, 1e-9) && near(deep.Td, Td, 1e-9),
    `Tiefere Fuge: V_d − 1.35·|E_av| in N′ = ${Nd.toFixed(3)} (App ${deep.N.toFixed(3)}) und T_d = ${Td.toFixed(3)} (App ${deep.Td.toFixed(3)}) kN/m`));
  const NUK = 0.8 * level.V - 1.35 * force(4.55) * tan(15);
  checks.push(check(near(level.depth, 4.55, 1e-9) && near(level.N, NUK, 1e-9) && near(level.Td, 1.35 * force(4.55), 1e-9),
    `Waagrechte Fuge: E_av bis z_UK = 4.55 m, V′_d = ${NUK.toFixed(3)} (App ${level.N.toFixed(3)}), nicht nur bis zur Sohle (${(0.8 * level.V - 1.35 * force(4.1) * tan(15)).toFixed(3)})`));

  // Kohäsion nur auf der gedrückten Breite: Sand bis zur Sohle, darunter Boden mit c 12; Resultierende mit E_av und M_av
  const model = eavModel({ H: 3.6, alpha: 15, delta: '0' }, { pressureOn: 'back', hW: 360, hFL: 50, hFM: 50, hFR: 50, bL: 20, bW: 80, bWtop: 50, bR: 0, slidingCohesion: true }, [{ h: 4.1, gamma: 20, phi: 32 }, { h: 8, gamma: 20, phi: 24, c: 12 }]);
  const cut = eavRun(model).wall;
  const cw = cut.sliding.cohesionWidth;
  const E = force(4.1);
  // Dreieck bis zur Sohle, bei OK Fundament (z = 3.6 m) geteilt: oben am Wandrücken, unten am Fersenende
  const k = 3.6 / 4.1;
  const x = k ** 2 * (1 + 1.2 * tan(15)) + (1 - k ** 2) * 1; // b = 1.0 m
  let [G, MG] = [25 * 0.5, 25 * 0.5 * 0.5];
  for (let i = 0; i < 3600; i += 1) { const y = (i + 0.5) / 1000; const w = 0.8 - (0.3 * y) / 3.6; G += (25 * w) / 1000; MG += (25 * w * (1 + y * tan(15) - w / 2)) / 1000; }
  const N = G - E * tan(15);
  const xR = (MG - (E * 4.1) / 3 - E * tan(15) * x) / N;
  const e = Math.abs(0.5 - xR);
  const bc = 3 * (0.5 - e); // klaffende Fuge: e > b/6
  checks.push(check(near(cw.N, N, 1e-6) && near(cw.xR, xR, 1e-6) && !cw.full && near(cw.L, bc, 1e-6) && near(cut.sliding.cDotL, (12 / 1.5) * bc, 1e-5),
    `Gedrückte Breite mit E_av: x_R = ${xR.toFixed(3)} m, b_c = ${bc.toFixed(3)} m (App ${cw.L.toFixed(3)})`));

  // Kohäsion grösser als der Anteil aus dem Bodengewicht: Der Rest mindert die Auflast, auch im anhebenden Anteil
  const low = eavRun(eavModel({ H: 1, q: 60, qCategory: 'Q1', alpha: 10, delta: '0' }, { pressureOn: 'back', hW: 100, hFL: 40, hFM: 40, hFR: 40, bL: 40, bW: 80, bWtop: 40, bR: 0 }, [{ h: 9, gamma: 20, phi: 30, c: 5 }]));
  const [part] = low.ep.active.parts;
  const soil = 0.5 * 20 * part.K * 1.4 ** 2;
  const rest = soil - part.Ec;
  const design = 1.5 * (part.K * 60 * 1.4 + rest) * tan(10);
  const lift = low.wall.sliding.lift;
  checks.push(check(part.governs !== 'min' && rest < 0 && lift && near(lift.design, design, 1e-9),
    `Kohäsion grösser als der Bodenanteil: E_av,d = 1.5·(E_aq − Rest)·tan 10° = ${design.toFixed(3)} kN/m (App ${lift ? lift.design.toFixed(3) : 'ohne'})`));
  return { title: 'Stützmauer: anhebender Erddruck in den Fugen und mit Kohäsion (Handrechnung 28.12.2026)', checks };
}

// Gegenprobe: E_av in Streifen direkt aus der Druckfigur, daraus F_K, F_G (ebene Sohle, ohne Nocke) und σ_max, an Zufallsmauern
function verticalPressureStrips() {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const between = (a, b, st = 1) => Math.round((a + rnd() * (b - a)) / st) * st;
  const count = { all: 0, lift: 0, tip: 0, slide: 0, applied: 0, larger: 0 };
  let worst = 0;
  const wrong = [];
  const compare = (name, app, hand) => {
    const d = Math.abs(app - hand) / Math.max(1, Math.abs(hand));
    if (d < 5e-3) worst = Math.max(worst, d);
    else wrong.push(`${name}: App ${app}, Streifen ${hand}`);
  };
  for (let run = 0; run < 160; run += 1) {
    const H = between(2, 5, 0.5);
    const soil = () => ({ gamma: between(17, 21), phi: between(25, 38), c: pick([0, 0, 4]) });
    const layers = rnd() < 0.5 ? [{ h: 14, ...soil() }] : [{ h: between(1, H, 0.25), ...soil() }, { h: 12, ...soil() }];
    const model = eavModel({ H, q: pick([0, 5, 20]), qCategory: pick(['Q1', 'G']), gws: rnd() < 0.3 ? between(1, H, 0.25) : null, alpha: between(-10, 20), delta: pick(['0', '1/3', '2/3']) },
      { pressureOn: 'back', axis: pick(['toeL', 'toeL', 'heelR']), hW: H * 100, hFL: 50, hFM: 50, hFR: 50, bL: between(20, 120, 10), bW: between(80, 200, 10), bWtop: between(30, 80, 10), bR: pick([0, 0, 40]) }, layers);
    const { ep, wall } = eavRun(model);
    if (!wall.ok || !wall.soilPressure || !wall.vertical) continue;
    count.all += 1;
    const g = wall.geometry;
    const joint = g.D - g.hFM;
    const xOf = (z) => (z > joint ? g.x.heelR : g.x.wallR + (joint - z) * Math.tan(model.alpha * RAD));
    const ratio = { 0: 0, '1/3': 1 / 3, '2/3': 2 / 3 }[model.delta];
    const S = { E: [0, 0], q: [0, 0], w: [0, 0] }; // [Kraft, Moment um x = 0], nach unten positiv
    const add = (key, f, z) => { S[key][0] += f; S[key][1] += f * xOf(z); };
    const n = 1500;
    for (const p of ep.active.parts) {
      const min = p.governs === 'min';
      const t = Math.tan((ratio * (min ? 40 : p.phi) - model.alpha) * RAD);
      for (let i = 0; i < n && p.h > 0; i += 1) {
        const s = (i + 0.5) / n;
        const z = p.top + s * p.h;
        const [top, bottom, coh] = min ? [p.min.top, p.min.bottom, 0] : [p.eTop, p.eBottom, (p.Ec || 0) / p.h];
        const e = top + (bottom - top) * s;
        const eq = Math.min((min ? p.Kmin : p.K) * model.q, e);
        if (e - coh > 0) { add('E', ((e - coh - eq) * p.h * t) / n, z); add('q', (eq * p.h * t) / n, z); }
      }
    }
    for (const p of (ep.water && ep.water.parts) || []) {
      const h = p.bottom - p.top;
      for (let i = 0; i < n; i += 1) { const s = (i + 0.5) / n; add('w', ((p.eTop + (p.eBottom - p.eTop) * s) * h * Math.tan(-model.alpha * RAD)) / n, p.top + s * h); }
    }
    const V = S.E[0] + S.q[0] + S.w[0];
    const M = S.E[1] + S.q[1] + S.w[1];
    compare('E_av', wall.vertical.V, V);
    compare('M_av', wall.vertical.M, M);
    const lift = V < -1e-9;
    const { tipping: t, sliding: s, axis } = wall;
    // Boden zuerst mit der Kohäsion verrechnet: Ein Rest gegen die Auflast mindert sie, der Bemessungswert ist nie negativ
    const factored = (E, q, w, [gE, gQ, gW]) => { const rest = E < 0 && q > 0 ? [0, Math.max(0, q + E)] : [E, q]; return Math.max(0, gE * rest[0] + gQ * rest[1] + gW * w); };
    if (lift) count.lift += 1;
    if (t.lift) count.tip += 1;
    if (s.lift) count.slide += 1;
    if (wall.soilPressureEav.applied) count.applied += 1;
    if (wall.soilPressureEav.larger) count.larger += 1;
    if (!lift && (t.lift || s.lift || wall.soilPressureEav.applied)) wrong.push('angesetzt, ohne dass E_av anhebt');
    const over = ([f, m]) => f * axis.x - m; // kippend positiv um die Kippachse
    const Mlift = lift ? factored(over(S.E), over(S.q), over(S.w), [t.gammaE, t.gammaQ, t.gammaW]) : 0;
    const base = wallTippingValues({ ...t }).MdriveDesign;
    if (base + Mlift > 1e-6) compare('F_K', t.S, Math.max(0, t.MstabDesign) / (base + Mlift));
    const U = wall.uplift ? wall.uplift.U : 0;
    const Vlift = lift ? factored(-S.E[0], -S.q[0], -S.w[0], [s.gammaE, s.gammaQ, s.gammaW]) : 0;
    if (s.denominator > 1e-6) compare('F_G', s.F, (Math.max(0, 0.8 * s.N - Vlift - 1.2 * U) * Math.tan(s.sole.phi * RAD)) / s.gammaPhi / s.denominator);
    // Sohldruck mit q: derselbe Satz, E_av dazu
    const [a, b] = [wall.soilPressureEav.without, wall.soilPressureEav.with].map((x) => (x.cases ? x.cases.withQ : x));
    const N = a.V - (a.U || 0) + V;
    const e = Math.abs(a.b / 2 - (a.Mv.total + a.Mh - (a.MU || 0) + M) / N);
    if (N > 0 && b.valid && e < a.b / 2 - 1e-6) compare('σ_max', b.sigmaMax, e <= a.b / 6 ? (N / a.b) * (1 + (6 * e) / a.b) : (2 * N) / (3 * (a.b / 2 - e)));
    else if (b.valid) wrong.push('Sohldruck mit E_av: gültig, obwohl die Resultierende ausserhalb liegt');
  }
  return { title: 'Stützmauer: senkrechter Erddruck E_av in Streifen (Entscheide 28.12.2026)', checks: [
    check(!wrong.length, `${count.all} Zufallsmauern: E_av, M_av, F_K, F_G und σ_max wie aus den Streifen (grösste Abweichung ${worst.toExponential(1)})${wrong.length ? ` – ${wrong.length} falsch: ${wrong.slice(0, 4).join('; ')}` : ''}`),
    check(count.all > 100 && count.lift > 30 && count.tip > 15 && count.slide > 30 && count.applied > 3 && count.larger > 10, `Abgedeckt: ${JSON.stringify(count)}`),
  ] };
}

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
    checks.push(check(res.heelR.surcharge.M < 0 && !res.heelR.surcharge.resisting && res.heelR.surcharge.driving, 'Kipp R: Auflast links der Achse wirkt kippend, auch bei Kategorie G (wie Desktop)'));
    checks.push(check(Object.values(res).every((r) => near(r.sliding.Nsurcharge, r.surcharge.G, 1e-12) && near(r.sliding.N, res.toeL.sliding.N, 1e-9)), 'Gleiten: G_q (Kategorie G) zählt in N bei jeder Kippachse, N gleich (Prüfrunde 5, O6)'));
    checks.push(check(res.toeL.tipping.S > res.wallL.tipping.S && res.wallL.tipping.S > res.heelR.tipping.S, 'S_K nimmt von Kipp L nach Kipp R ab'));
    // Auflast vor der Achse (Entscheid 08.12.2026): treibend in der Gruppe Auflast – × γ_Q = 1.5 bei Q1, × γ_G = 1.35
    // bei G (nicht × γ_E); ΣM_q = |M_q| + kippende Momente der Druckanteile aus der Auflast
    {
      const tipQ = (category, gammaE) => {
        const r = run(wallCase({ ...base, qCategory: category, wall: { ...RECT, axis: 'heelR', ...(gammaE ? { gammaE } : {}) } }));
        const row = r.moments.rows.find((item) => item.kind === 'surcharge');
        const fromPressures = r.moments.rows.filter((item) => item.kind === 'pressure' && item.use === 'drive' && item.group === 'surcharge').reduce((s, item) => s - item.M, 0);
        const t = r.tipping;
        const design = t.earthNetRaw * t.gammaE + t.surchargeNetRaw * t.gammaQ + t.waterNetRaw * t.gammaW;
        return { r, row, t, ok: r.ok && row && row.use === 'drive' && row.group === 'surcharge' && near(t.surchargeRaw, -row.M + fromPressures, 1e-9) && near(t.MdriveDesign, design, 1e-9) };
      };
      const q1 = tipQ('Q1');
      const g = tipQ('G');
      const gHigh = tipQ('G', 1.5);
      checks.push(check(q1.ok && g.ok && near(q1.t.gammaQ, 1.5) && near(g.t.gammaQ, 1.35) && near(gHigh.t.surchargeRaw, g.t.surchargeRaw, 1e-9) && near(gHigh.t.gammaQ, 1.35),
        'Kipp R: Auflast vor der Achse treibend × γ_Q = 1.5 (Q1) bzw. × γ_G = 1.35 (G), unabhängig von γ_E; ΣM_q mit |M_q|'));
    }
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
    checks.push(check(WALL_GAMMA_PASSIVE === 0.7 && WALL_GAMMA_G_SLIDING === 0.8 && WALL_GAMMA_E_INF === 0.7, 'feste Faktoren der Desktop-App: 0.7 passiv, γ_G = 0.8 auf der Eigenlast beim Gleiten, 0.7 passiv beim Gleiten'));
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
    // Erdwiderstand unter der Kippachse überwiegt (tiefe Nocke, kleine Mauer): F_K = 0 statt negativ (Prüfrunde 26-12, A32R1)
    const tipNeg = wallTippingValues({ stabRaw: 20, passiveRaw: -40, driveRaw: 10, gammaStab: 0.9, gammaE: 1.35 });
    const tipPos = wallTippingValues({ stabRaw: 20, passiveRaw: -10, driveRaw: 10, gammaStab: 0.9, gammaE: 1.35 });
    checks.push(check(tipNeg.noStab && tipNeg.S === 0 && near(tipNeg.MstabDesign, 18 - 28, 1e-9) && !tipPos.noStab && near(tipPos.S, (18 - 7) / 13.5, 1e-9),
      `M_stb,d ≤ 0 → F_K = 0 (noStab), sonst M_stb,d / M_dst,d (${tipNeg.S}, ${tipPos.S})`));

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

    // Hüllkurve (Entscheid 26.12.2026): Die Nachweise hängen nicht davon ab, wie derselbe Boden in Schichten geteilt ist
    {
      const real = (hs, changes = {}) => {
        const model = emptyModel();
        Object.assign(model, { mode: 'wall', H: 5, q: 10, qCategory: 'Q1', delta: '2/3', minPressure: true, passiveFromActive: true, ...changes });
        model.layers = hs.map((h, i) => ({ id: i, side: 'active', name: '', h, gamma: 20, phi: 25, c: 10, ME: null }));
        model.wall = { ...defaultWall(5), crown: 0 };
        return computeWall(model, computeEarthPressure(model, wallEarthPressureOptions(model)));
      };
      for (const changes of [{}, { gws: 3 }, { beta: 8 }]) {
        const [one, many] = [real([12], changes), real([1.7, 2.1, 0.9, 7.3], changes)];
        const values = (w) => [w.tipping.S, w.sliding.F, w.soilPressure.e, w.soilPressure.sigmaMax, w.soilPressure.cases.withoutQ.e, w.soilPressure.cases.withoutQ.sigmaMax];
        const [a, b] = [values(one), values(many)];
        checks.push(check(one.pressures.some((p) => p.source === 'min') && one.pressures.some((p) => p.type === 'cohesion') && a.every((v, i) => near(v, b[i], 1e-9)), `Kohäsion ${JSON.stringify(changes)}: Kippen, Gleiten und Sohldruck gleich für eine und für vier Schichten (F_K = ${a[0].toFixed(4)} / ${b[0].toFixed(4)})`));
      }
      const notice = (w) => w.warnings.filter((x) => x.code === 'wallMinPressureGoverns');
      const partly = notice(real([12]));
      const whole = notice(real([1.5, 10.5])).find((x) => x.params.layer === 1);
      checks.push(check(partly.length === 1 && partly[0].params.whole === false && /in einem Teil der Tiefe/.test(message(partly[0])) && whole && whole.params.whole === true && !/in einem Teil/.test(message(whole)), `Meldung Mindesterddruck: einmal je Schicht, sagt ob in der ganzen Schicht (${partly.map((x) => message(x)).join(' | ')})`));
    }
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
    // Entscheid 08.12.2026: mit Sohlwasserdruck U zählt der Boden auch unter dem GWS mit γ (der Auftrieb steckt in U;
    // mit γ′ wäre er doppelt abgezogen). Die Teilflächen bleiben geteilt (wet) wie die Desktop-Teilschichten.
    checks.push(check(r.uplift && r.uplift.U > 0 && r.earthLoads.faces.some((f) => f.wet) && r.earthLoads.faces.filter((f) => f.wet).every((f) => f.gamma === (f.side === 'active' ? 21 : 20)) && r.earthLoads.faces.filter((f) => !f.wet).every((f) => f.gamma === (f.side === 'active' ? (f.nr === 1 ? 19 : 21) : 20)), 'Erdkörper unter GWS mit γ (Auftrieb im Sohlwasserdruck U), Teilflächen wie die Desktop-Teilschichten'));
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

  // ---------- Fallendes Gelände vor der Mauer (β_p < 0): Erdwiderstand ab dem Gelände an der Spornspitze ----------
  // Prüfrunde 10.12.2026 (Fund 1): vorher begann E_ph auf der Höhe des Geländes an der Wand – Gleiten „erfüllt“ statt
  // „nicht erfüllt“. Handrechnung (eigene Werte): D = 4.50, T = 1.50; Gelände an der Spornspitze 1.50·tan 20° = 0.546 m
  // tiefer, h′ = 0.954 m; K_ph = 1.760 → E_ph = ½·1.760·20·0.954² = 16.02 kN/m; F_G = 48.90/(72.45 − 0.7·16.02) = 0.798.
  {
    const checks = [];
    const mod = await import('./earth-pressure.js');
    const model = defaultModel();
    Object.assign(model, { mode: 'wall', H: 3, q: 0, beta: 0, alpha: 0, delta: '2/3', betaP: -20, gws: null, pSole: 0,
      layers: [{ id: 0, side: 'active', h: 10, gamma: 19, phi: 30, c: 0 }, { id: 1, side: 'passive', h: 3, gamma: 20, phi: 30, c: 0 }] });
    Object.assign(model.wall, { hW: 400, bWtop: 30, bW: 30, bL: 150, bR: 60, hFL: 40, hFM: 50, hFR: 50, axis: 'toeL', pressureOn: 'heel', crown: 0, crownDrop: 0, soleAngle: 0, keyB: 0, keyT: 0 });
    const options = wallEarthPressureOptions(model);
    const ep = mod.computeEarthPressure(model, options);
    const r = collect(computeWall(model, ep));
    checks.push(check(near(options.passiveTop, 3 + 1.5 * Math.tan((20 * Math.PI) / 180), 1e-9) && near(ep.passive.top, options.passiveTop, 1e-9),
      `Gelände an der Spornspitze: z = H + b_L·tan 20° = ${options.passiveTop.toFixed(3)} m`));
    checks.push(check(near(ep.passive.E, 0.5 * 1.76 * 20 * (4.5 - options.passiveTop) ** 2, 0.02), `E_ph = ½·K_ph·γ·h′² = ${ep.passive.E.toFixed(2)} kN/m (Hand 16.02)`));
    checks.push(check(near(r.earthLoads.total.G, 68.91, 0.01) && near(r.earthLoads.passive.G, 23.31, 0.01), 'Erde über dem Sporn unverändert mit dem wirklichen Gelände (23.31 kN/m)'));
    checks.push(check(near(r.sliding.F, 0.798, 0.001) && r.sliding.F < 1 && near(r.tipping.S, 1.685, 0.001), `Gleiten F_G = ${r.sliding.F.toFixed(3)} < 1 (nicht erfüllt), Kippen S = ${r.tipping.S.toFixed(3)}`));
    checks.push(check(r.geometry.passiveDrop && near(r.geometry.passiveDrop.dh, 0.546, 0.001) && near(r.geometry.passiveDrop.x, 1.5, 1e-6), 'Ergebnis nennt Δh_p und x_W für den Lösungsweg'));
    const flat = { ...model, betaP: 0 };
    checks.push(check(wallEarthPressureOptions(flat).passiveTop === undefined && wallEarthPressureOptions({ ...model, betaP: 10 }).passiveTop === undefined, 'waagrechtes und steigendes Gelände: Erdwiderstand ab H wie bisher'));
    const deep = { ...model, betaP: -45, wall: { ...model.wall, bL: 300 } };
    const dep = mod.computeEarthPressure(deep, wallEarthPressureOptions(deep));
    checks.push(check(dep.passive && dep.passive.E === 0 && collect(computeWall(deep, dep)).ok, 'Gelände an der Spornspitze unter der Sohle: kein Erdwiderstand, Rechnung läuft'));
    groups.push({ title: 'Stützmauer: fallendes Gelände vor der Mauer (β_p < 0)', checks });
  }

  // ---------- Auflast bei geneigter Wand: Geländestreifen vom Wandrücken bis zum Fersenende (Prüfrunde 5, O1) ----------
  {
    const checks = [];
    const wall = { hW: 400, bW: 60, bWtop: 30, bL: 50, bR: 150, hFL: 50, hFM: 50, hFR: 50 };
    const mod = await import('./earth-pressure.js');
    const at = (alpha) => {
      const { model } = wallCase({ H: 4, q: 20, qCategory: 'G', alpha, layers: [{ h: 10, gamma: 19, phi: 30 }], passive: [{ h: 3, gamma: 19, phi: 30 }], wall });
      model.delta = '2/3';
      return run({ model, ep: mod.computeEarthPressure(model, wallEarthPressureOptions(model)) });
    };
    const r15 = at(15);
    const xt = 1.1 + 4 * Math.tan((15 * Math.PI) / 180);
    checks.push(check(near(r15.surcharge.from, xt, 1e-9) && near(r15.surcharge.width, 2.6 - xt, 1e-9) && near(r15.surcharge.width, 0.428, 1e-3)
      && near(r15.surcharge.G, 20 * (2.6 - xt), 1e-9) && near(r15.surcharge.x, (xt + 2.6) / 2, 1e-9) && r15.surcharge.tilted,
    `α = 15°: b_q = b − x_tR = 2.60 − ${xt.toFixed(3)} = ${r15.surcharge.width.toFixed(3)} m, G_q = ${r15.surcharge.G.toFixed(2)} kN/m (statt q·b_R = 30)`));
    const r0 = at(0);
    checks.push(check(near(r0.surcharge.width, 1.5, 1e-12) && near(r0.surcharge.G, 30, 1e-12) && near(r0.surcharge.x, 1.85, 1e-12) && !r0.surcharge.tilted, 'α = 0: b_q = b_R, G_q = q·b_R wie bisher'));
    const rm8 = at(-8);
    checks.push(check(rm8.surcharge.width > 1.5 && near(rm8.surcharge.width, 2.6 - (1.1 - 4 * Math.tan((8 * Math.PI) / 180)), 1e-9), 'α = −8°: Streifen breiter als b_R'));
    const tr = r15.geometry.terrainAtWall.right;
    const soilFrom = Array.isArray(tr) ? tr[0] : tr.x;
    checks.push(check(near(soilFrom, r15.surcharge.from, 1e-9), `Streifen beginnt am Wandrücken auf Geländehöhe wie der Erdkörper (x ${Number(soilFrom).toFixed(3)})`));
    checks.push(check(r15.sliding.F < r0.sliding.F, 'α = 15°: weniger haltende Auflast, F_G kleiner'));
    groups.push({ title: 'Stützmauer: Auflast bei geneigter Wand (Geländestreifen)', checks });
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
        && base.r.sliding.inclined === false && near(base.r.sliding.Nd, 0.8 * V0, 1e-9) && base.r.sliding.Nnormal === base.r.sliding.Nd && base.r.sliding.Td === base.r.sliding.denominator
        && base.r.soilPressure.b === 2.5 && base.r.soilPressure.N === V0 && base.r.geometry.bSlope === 2.5 && base.r.geometry.special === false,
      `Sohle 0°: F_G = γ_G·N·tan φ/γ_φ / (γ_E·E) = ${base.r.sliding.F.toFixed(3)} wie bisher, N′ = N_d = 0.8·N, T_d = H_d, b′ = b`));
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
      // Entscheid 08.12.2026: N′ mit dem charakteristischen H (hier H = E, nichts hält), der Lastfaktor nur auf T_d.
      // Entscheid Prüfrunde 26-12: γ_G = 0.8 auf der Eigenlast V – in N′ und in T_d (V_d = 0.8·V), nicht auf H.
      const Vd = 0.8 * V;
      const Nn = Vd * c + E * s;
      const Td = Hd * c - Vd * s;
      const FG = (Nn * tan30) / 1.2 / Td;
      const sl = s10.r.sliding;
      checks.push(check(sl.inclined && near(sl.Hd, Hd, 1e-6) && near(sl.Hk, E, 1e-6) && near(sl.Nd, Vd, 1e-6) && near(sl.Nnormal, Nn, 1e-6) && near(sl.Td, Td, 1e-6) && near(sl.denominator, Td, 1e-6) && near(sl.F, FG, 1e-6) && near(sl.L, 2.5 / c, 1e-9),
        `Gleiten in der schiefen Fuge: V_d = 0.8·V, N′ = V_d·cos + H·sin = ${Nn.toFixed(2)} (H charakteristisch), T_d = H_d·cos − V_d·sin = ${Td.toFixed(2)}, F_G = ${FG.toFixed(3)}`));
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
      // Wasser (Entscheid 08.12.2026): netto bis zur Spornspitze (H + T, hier T = 0), darunter bis zur Fersenunterkante der
      // volle Druck von hinten: Trapez von 10·(3.5 − 3) = 5 bis 10·(h − 3), E = (5 + 5 + 10·Δh)/2·Δh = 5·Δh + 5·Δh².
      // Sohlwasserdruck: vorn z_v = max(GWS, H) = 3.5 = D → u_Sp = 0, hinten u_F = 10·(D + Δh − 3) → Dreieck,
      // U = u_F·b/2 / cos α_s, Lage s_U = ⅔·b / cos α_s (entlang der Sohle)
      const wet = make({ soleAngle: 10 }, { gws: 3 });
      const wp = wet.e.water.parts;
      const uF = 10 * (0.5 + drop);
      const Uw = (uF * 2.5) / 2 / c;
      const Ew = 5 * drop + 5 * drop * drop;
      checks.push(check(wet.r.ok && wp.length === 2 && wp[1].below && near(wp[1].top, 3.5, 1e-9) && near(wp[1].bottom, h, 1e-8) && near(wp[1].E, Ew, 1e-7)
        && near(wet.r.uplift.uToe, 0, 1e-9) && near(wet.r.uplift.uHeel, uF, 1e-9) && near(wet.r.uplift.U, Uw, 1e-6) && near(wet.r.uplift.s, ((2 / 3) * 2.5) / c, 1e-9),
      `Grundwasser: netto bis zur Spornspitze, darunter voll bis zur Fersenunterkante (E = ${Ew.toFixed(3)} kN/m); U = ${Uw.toFixed(2)} kN/m in s_U = ⅔·b′`));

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
      // Entscheid Prüfrunde 26-12: Der Erdwiderstand zählt beim Kippen mit seinem Vorzeichen, sobald die Nocke beim Gleiten
      // mitzählt. Hier liegt er ganz unter der Kippachse (Dreieck von z = 3.5 bis 4.0, Angriff in z = 3.5 + ⅔·0.5 =
      // 3.833, Hebel D − z = −⅓ m): ΣM_p = −E_p/3, er kippt und geht ganz von den haltenden
      // Momenten ab: ohne 0.7 (Entscheid 26.12.2026), denn E_p ist kleiner als der Schub 1.35·E_ah.
      const FKk = (0.9 * Mstk - Ep / 3) / (1.35 * E0 * 3.5 / 3);
      checks.push(check(key.r.moments.signed && key.r.moments.passiveSigned && near(key.r.tipping.passiveRaw, -Ep / 3, 1e-6)
        && near(key.r.tipping.passiveAboveRaw, 0, 1e-9) && near(key.r.tipping.passiveBelowRaw, -Ep / 3, 1e-6) && near(key.r.tipping.S, FKk, 1e-6),
      `Kippen mit Nocke: Erdwiderstand ganz unter der Kippachse kippt, ΣM_p = −E_p/3 = ${(-Ep / 3).toFixed(3)} kNm/m, F_K = (0.9·ΣM_stb + 1.0·ΣM_p)/M_dst,d = ${FKk.toFixed(3)}`));
      const xRk = (Mstk - E0 * 3.5 / 3 - 0.7 * Ep / 3) / Vk; // Erdwiderstand × 0.7 wie beim Gleiten (Entscheid 26.12.2026)
      checks.push(check(near(key.r.soilPressure.b, 2.5, 1e-12) && near(key.r.soilPressure.N, Vk, 1e-6) && near(key.r.soilPressure.xR, xRk, 1e-6),
        'Sohldruck mit Nocke: in der Sohle ohne die Nocke (b unverändert), Momente um die Spornecke mit 0.7 · Erdwiderstand'));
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
      // Wandneigung und schräge Krone: b_Wo gilt ab der Rückseite auf der Höhe der vorderen Ecke. Gleich dick bleibt ein
      // Parallelogramm, die Kanten kreuzen sich nie (Prüfrunde 10.12.2026: vorher G_W bis 4.6-fach zu klein, ohne Meldung)
      const leanSame = make({ bW: 30, bWtop: 30, crownDrop: 100 }, { alpha: 10 });
      const hW = leanSame.m.wall.hW / 100;
      checks.push(check(leanSame.r.ok && near(leanSame.r.bodies.wall.A, 0.3 * (hW - 1) + 0.5 * 0.3 * 1, 1e-9),
        `Geneigte Wand, b_W = b_Wo, vorn 1 m tiefer: A_W = 0.30·${(hW - 1).toFixed(2)} + ½·0.30·1.00 m² (Parallelogramm + Kronendreieck)`));
      const crossing = (P) => {
        const o = (p, q, r) => { const v = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return Math.abs(v) < 1e-9 ? 0 : Math.sign(v); };
        const cut = (a1, a2, b1, b2) => o(a1, a2, b1) * o(a1, a2, b2) < 0 && o(b1, b2, a1) * o(b1, b2, a2) < 0;
        return cut(P[0], P[1], P[2], P[3]) || cut(P[1], P[2], P[3], P[0]);
      };
      let shapes = 0;
      let crossed = 0;
      for (const alpha of [-30, -10, 0, 10, 30]) {
        for (const bWtop of [0, 10, 30, 60]) {
          for (const crownDrop of [-300, -100, -20, 20, 100, 250]) {
            const s = make({ bW: 60, bWtop, crownDrop }, { alpha });
            if (!s.r.ok) continue;
            shapes += 1;
            if (crossing(s.r.geometry.wall)) crossed += 1;
          }
        }
      }
      checks.push(check(shapes > 100 && crossed === 0, `Wandneigung × b_Wo × Kronengefälle: ${shapes} Wandformen, keine schneidet sich selbst`));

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

  // ---------- Entscheide vom 08.12.2026: Sohlwasserdruck, Sohldruck ohne q, Sohlkohäsion auf b_c, Kippachse Ferse,
  // tiefere Gleitfuge (Handrechnung mit dem echten Erddruck; K = 0.279 für φ = 30°, δ = ⅔·φ, wie oben) ----------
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
      // Fundament 250 × 50 cm, Wand 40 × 300 cm, Sporn 60, Ferse 150; D = H = 3.50 m (T = 0)
      const G1 = { bL: 60, bW: 40, bWtop: 40, bR: 150, hFL: 50, hFM: 50, hFR: 50, hW: 300 };
      const sand = (h = 12, extra = {}) => ({ id: 1, side: 'active', h, gamma: 20, phi: 30, c: 0, ME: 40, ...extra });
      const make = (wall = {}, top = {}, layers = [sand()]) => {
        const m = emptyModel();
        Object.assign(m, { mode: 'wall', H: 3.5, q: 0, beta: 0, alpha: 0, delta: '2/3', continueLast: true, minPressure: false, ...top });
        m.layers = layers;
        m.wall = { ...defaultWall(m.H), crown: 0, axis: 'toeL', ...G1, ...wall };
        const e = mod.computeEarthPressure(m, wallEarthPressureOptions(m));
        return { m, e, r: collect(computeWall(m, e)) };
      };
      const same = (a, b) => JSON.stringify([a.tipping, a.sliding, a.soilPressure, a.bodies, a.pressures, a.earthLoads]) === JSON.stringify([b.tipping, b.sliding, b.soilPressure, b.bodies, b.pressures, b.earthLoads]);
      const tan30 = Math.tan(Math.PI / 6);
      const base = make();
      const K = base.e.active.parts[0].K;
      const V0 = 25 * (2.5 * 0.5 + 0.4 * 3) + 1.5 * 3 * 20; // 61.25 + 90 = 151.25 kN/m
      const Mv0 = 25 * (1.25 * 1.25 + 1.2 * 0.8) + 90 * 1.75; // 220.5625 kNm/m um die Spornspitze

      // --- 1 Sohlwasserdruck U: GWS 2.50 m. Vorn steht das Wasser höchstens bis zum Gelände (z_v = max(2.5, 3.5) = 3.5 = D)
      // → u_Sp = 0; hinten u_F = 10·(3.5 − 2.5) = 10 kN/m². Dreieck: U = ½·10·2.5 = 12.5 kN/m in x_U = ⅔·2.5 = 1.667 m.
      const wet = make({}, { gws: 2.5 });
      const u = wet.r.uplift;
      checks.push(check(wet.r.ok && u && near(u.uToe, 0, 1e-12) && near(u.uHeel, 10, 1e-12) && near(u.U, 12.5, 1e-9) && near(u.x, 2.5 * 2 / 3, 1e-9) && u.key === null,
        'Sohlwasserdruck: u_Sp = 0, u_F = 10·(D − GWS) = 10 kN/m², U = ½·10·2.5 = 12.5 kN/m in x_U = ⅔·b'));
      // Kippen: E = K·(½·20·2.5² + 50·1 + ½·10·1²) mit Hebeln 1.833 / 0.5 / 0.333 → ΣM_E = 141.25·K; Wasser ½·10·1² = 5 kN/m
      // mit Hebel ⅓ m; U kippt mit 12.5·1.667 = 20.83 kNm/m. Wasser und U × 1.05, Boden × 1.35, Gewichte (mit vollem γ) × 0.9.
      const ME = 141.25 * K;
      const Mw = 5 / 3 + 12.5 * (5 / 3);
      const FK = (0.9 * Mv0) / (1.35 * ME + 1.05 * Mw);
      const uRow = wet.r.moments.rows.find((row) => row.kind === 'uplift');
      checks.push(check(uRow && uRow.use === 'drive' && uRow.group === 'water' && near(uRow.M, -12.5 * 5 / 3, 1e-9) && near(wet.r.tipping.waterRaw, Mw, 1e-9)
        && near(wet.r.tipping.stabRaw, Mv0, 1e-9) && near(wet.r.tipping.S, FK, 1e-9),
      `Kippen mit U: M_U = 12.5·1.667 = 20.83 kNm/m kippt, × 1.05 wie der Wasserdruck; Beton und Boden voll → F_K = ${FK.toFixed(3)}`));
      // Gleiten (Entscheid Prüfrunde 26-12: γ_G = 0.8 nur auf der Eigenlast, nicht auf U): N_d = 0.8·151.25 = 121.0;
      // N′ = N_d − 1.2·U = 121.0 − 15 = 106.0 (vorher 0.8·(151.25 − 15) = 109.0); H_d = 1.35·E_Boden + 1.2·E_w, E_Boden = 117.5·K
      const Hd = 1.35 * 117.5 * K + 1.2 * 5;
      const FG = ((0.8 * V0 - 15) * tan30) / 1.2 / Hd;
      checks.push(check(near(wet.r.sliding.N, V0, 1e-9) && near(wet.r.sliding.U, 12.5, 1e-9) && near(wet.r.sliding.Ud, 15, 1e-9) && near(wet.r.sliding.Nd, 121, 1e-9)
        && near(wet.r.sliding.Nnormal, 106, 1e-9) && near(wet.r.sliding.Hd, Hd, 1e-9) && near(wet.r.sliding.F, FG, 1e-9),
      `Gleiten mit U: N′ = 0.8·N − 1.2·U = 121.0 − 15 = 106.0 kN/m, F_G = ${FG.toFixed(3)}`));
      // Sohldruck: N = V − U = 138.75; M = 220.5625 − ΣM_E − M_w − U·x_U
      const Nsp = V0 - 12.5;
      const Msp = Mv0 - ME - 5 / 3 - 12.5 * (5 / 3);
      const e = Math.abs(1.25 - Msp / Nsp);
      const sp = wet.r.soilPressure;
      checks.push(check(near(sp.N, Nsp, 1e-9) && near(sp.Nload, V0, 1e-9) && near(sp.U, 12.5, 1e-9) && near(sp.MU, 12.5 * 5 / 3, 1e-9) && near(sp.e, e, 1e-9)
        && near(sp.sigmaMax, (Nsp / 2.5) * (1 + (6 * e) / 2.5), 1e-9) && sp.cases === undefined,
      `Sohldruck mit U: N = V − U = 138.75 kN/m, M_U = U·x_U abgezogen, e = ${e.toFixed(4)} m (wirksame Pressung)`));
      // Boden über der Ferse mit vollem γ (90 kN/m statt 90 − 1.5·0.5·10 = 82.5 mit γ′)
      checks.push(check(near(wet.r.earthLoads.total.G, 90, 1e-9) && near(wet.r.bodies.total.G, 61.25, 1e-9), 'mit U: Boden über der Ferse mit γ (90 kN/m), Beton mit vollem Gewicht'));
      // Achse „Ferse aussen“: U liegt vor der Achse und hielte – die günstige Wirkung wird nicht angesetzt
      const wetHeel = make({ axis: 'heelR' }, { gws: 2.5 });
      const uHeel = wetHeel.r.moments.rows.find((row) => row.kind === 'uplift');
      // (Hebel s_U − s_K = 1.667 − 2.5 < 0 → M = +12.5·0.833); es kippt nur der Wasserdruck auf die Ebene: 5·⅓ = 1.667 kNm/m
      checks.push(check(uHeel && uHeel.use === 'none' && near(uHeel.M, 12.5 * (2.5 - 5 / 3), 1e-9) && near(wetHeel.r.tipping.waterRaw, 5 / 3, 1e-9),
        'Achse an der Ferse: U vor der Achse hält nicht mit (use none), nur der Wasserdruck kippt (5·⅓ kNm/m)'));
      // Schubnocke ganz im Wasser (GWS 0): unter der Nocke u + 10·t_N → Zuschlag 10·0.2·0.4 = 0.8 kN/m in x = 2.2 m
      const wetKey = make({ keyX: 200, keyB: 40, keyT: 20 }, { gws: 0, passiveFromActive: true });
      const uk = wetKey.r.uplift;
      const Uall = 0.5 * 35 * 2.5 + 0.8;
      checks.push(check(uk && uk.key && near(uk.key.Fv, 0.8, 1e-9) && near(uk.key.x, 2.2, 1e-9) && near(uk.U, Uall, 1e-9) && near(uk.x, (43.75 * (5 / 3) + 0.8 * 2.2) / Uall, 1e-9),
        `Sohlwasserdruck unter der Nocke: + γ_w·t_N über b_N (0.8 kN/m), U = 43.75 + 0.8 = ${Uall.toFixed(2)} kN/m`));
      // ohne Wasser an der Sohle (GWS unter der Sohle) bitgleich wie ohne GWS
      const deepGws = make({}, { gws: 4 });
      checks.push(check(deepGws.r.ok && deepGws.r.uplift === null && same(deepGws.r, base.r), 'GWS unter der Sohle: kein U, Ergebnis bitgleich wie ohne GWS'));

      // --- 2 Sohldruck mit und ohne veränderliche Auflast (Kategorie Q1)
      // a) G1 mit q = 10: mit q V = 151.25 + 15 = 166.25, M = 220.5625 + 26.25 − ΣM(E) − ΣM(E_q)
      const q10 = make({}, { q: 10, qCategory: 'Q1' });
      const MEq = 122.5 * K * (3.5 / 3);
      const Mq = 35 * K * 1.75;
      const eQ = Math.abs(1.25 - (Mv0 + 26.25 - MEq - Mq) / 166.25);
      const e0 = Math.abs(1.25 - (Mv0 - MEq) / V0);
      const c10 = q10.r.soilPressure.cases;
      checks.push(check(c10 && near(c10.withQ.N, 166.25, 1e-9) && near(c10.withoutQ.N, V0, 1e-9) && near(c10.withQ.e, eQ, 1e-9) && near(c10.withoutQ.e, e0, 1e-9)
        && q10.r.soilPressure.governing === 'withQ' && near(q10.r.soilPressure.e, eQ, 1e-12),
      `Sohldruck Q1: mit q e = ${eQ.toFixed(4)} m, ohne q e = ${e0.toFixed(4)} m → massgebend mit q`));
      // b) niedrige Wand mit langer Ferse (b = 3.40 m, H = 1.50 m): die Resultierende liegt hinter der Mitte, q schiebt sie
      // zurück zur Mitte. Ohne q: V = 25·2.1 + 60 = 112.5, M = 74.25 + 114 − 22.5·K·0.5; mit q: V = 142.5, M + 57 (30 kN/m im Hebel der Ferse) − 15·K·0.75
      const low = make({ hW: 100, bL: 0, bR: 300, influenceDepth: 2, Js: 0.5 }, { H: 1.5, q: 10, qCategory: 'Q1' });
      const lowE0 = Math.abs(1.7 - (188.25 - 22.5 * K * 0.5) / 112.5);
      const lowEQ = Math.abs(1.7 - (188.25 + 57 - 22.5 * K * 0.5 - 15 * K * 0.75) / 142.5);
      const lc = low.r.soilPressure.cases;
      checks.push(check(lc && near(lc.withoutQ.e, lowE0, 1e-9) && near(lc.withQ.e, lowEQ, 1e-9) && low.r.soilPressure.governing === 'withoutQ'
        && near(low.r.soilPressure.N, 112.5, 1e-9) && near(low.r.soilPressure.e, lowE0, 1e-12) && lowE0 > lowEQ,
      `Sohldruck Q1, lange Ferse: ohne q e = ${lowE0.toFixed(4)} m > mit q e = ${lowEQ.toFixed(4)} m → massgebend ohne q`));
      // σ_max für sich (Entscheid 25.12.2026): Der grösste Druck gehört hier zum Fall mit q, von Hand N/b·(1 + 6e/b)
      const lowMaxQ = (142.5 / 3.4) * (1 + (6 * lowEQ) / 3.4);
      const lowMax0 = (112.5 / 3.4) * (1 + (6 * lowE0) / 3.4);
      checks.push(check(low.r.soilPressure.sigmaCase === 'withQ' && near(lc.withQ.sigmaMax, lowMaxQ, 1e-9) && near(lc.withoutQ.sigmaMax, lowMax0, 1e-9) && lowMaxQ > lowMax0 && q10.r.soilPressure.sigmaCase === 'withQ',
        `Sohldruck Q1, lange Ferse: grösster Druck σ_max = ${lowMaxQ.toFixed(2)} mit q (ohne q ${lowMax0.toFixed(2)} kN/m²)`));
      // Setzung bleibt mit q: p = 142.5/3.4, s = p·B·J_s/(1000·M_E) = 142.5·0.5/40 000
      checks.push(check(low.r.settlement && near(low.r.settlement.p, 142.5 / 3.4, 1e-9) && near(low.r.settlement.s, (142.5 * 0.5) / 40000, 1e-12),
        'Setzung rechnet weiter mit der Auflast q (p = 142.5 / 3.4 kN/m²)'));
      // Kategorie G und q = 0: kein zweiter Fall
      checks.push(check(make({}, { q: 10, qCategory: 'G' }).r.soilPressure.cases === undefined && base.r.soilPressure.cases === undefined && make({}, { q: 0, qCategory: 'Q2' }).r.soilPressure.cases === undefined,
        'ständige Auflast (G) oder q = 0: nur ein Sohldruck-Fall'));

      // --- 3 Geneigte Sohle: N′ mit dem charakteristischen H (siehe Gruppe oben), hier mit U: N′ = V_d·cos + H·sin − 1.2·U,
      // V_d = 0.8·V (γ_G nur auf der Eigenlast, Entscheid Prüfrunde 26-12)
      const incl = make({ soleAngle: 10 }, { gws: 3 });
      const cs = Math.cos(10 * Math.PI / 180);
      const sn = Math.sin(10 * Math.PI / 180);
      const si = incl.r.sliding;
      checks.push(check(si.inclined && near(si.Nd, 0.8 * si.N, 1e-9) && near(si.Nnormal, 0.8 * si.N * cs + si.Hk * sn - 1.2 * incl.r.uplift.U, 1e-9) && near(si.Td, si.Hd * cs - 0.8 * si.N * sn, 1e-9) && si.Hk < si.Hd,
        'geneigte Sohle mit U: N′ = 0.8·V·cos α_s + H·sin α_s − 1.2·U (H charakteristisch), T_d = H_d·cos α_s − 0.8·V·sin α_s'));

      // --- 4 Sohlkohäsion nur auf der überdrückten Breite. Schicht 2 (c = 10) beginnt genau an der Sohle → Erddruck wie G1.
      // Mit q = 60 (Q1, hält nicht): M = 220.5625 − K·(122.5·3.5/3 + 60·3.5·1.75) = 78.156, x_R = M/151.25 = 0.517 m,
      // e = 1.25 − 0.517 = 0.733 > b/6 = 0.417 → b_c = 3·(b/2 − e) = 3·0.517 = 1.550 m, R_c = 10/1.5·b_c
      const clayBelow = [sand(3.5), sand(10, { id: 2, c: 10 })];
      const gap = make({ slidingCohesion: true }, { q: 60, qCategory: 'Q1' }, clayBelow);
      const cw = gap.r.sliding.cohesionWidth;
      const Mk = Mv0 - K * (122.5 * 3.5 / 3 + 60 * 3.5 * 1.75);
      const xRk = Mk / V0;
      const bc = 3 * xRk;
      checks.push(check(cw && !cw.full && near(cw.xR, xRk, 1e-9) && near(cw.e, 1.25 - xRk, 1e-9) && near(cw.L, bc, 1e-9) && near(gap.r.sliding.Rcohesion, (10 / 1.5) * bc, 1e-9)
        && gap.r.sliding.sole.nr === 2,
      `Sohlkohäsion, Fuge klafft: e = ${(1.25 - xRk).toFixed(3)} m > b/6, b_c = 3·(b/2 − e) = ${bc.toFixed(3)} m, R_c = c/γ_c·b_c = ${((10 / 1.5) * bc).toFixed(2)} kN/m`));
      const full = make({ slidingCohesion: true }, {}, clayBelow);
      checks.push(check(full.r.sliding.cohesionWidth.full && near(full.r.sliding.cohesionWidth.L, 2.5, 1e-12) && near(full.r.sliding.Rcohesion, (10 / 1.5) * 2.5, 1e-9),
        'Sohlkohäsion, e ≤ b/6: ganze Sohle, R_c = 10/1.5·2.5'));
      const noTick = make({}, {}, clayBelow);
      checks.push(check(noTick.r.sliding.cohesionWidth === undefined && noTick.r.sliding.Rcohesion === 0, 'ohne Haken: keine Sohlkohäsion, keine Breite b_c'));

      // --- 5 Kippachse „Ferse aussen“: wählbar, mit Hinweis am Feld
      const heel = make({ axis: 'heelR' });
      checks.push(check(heel.r.ok && heel.r.axis.key === 'heelR' && heel.r.warnings.some((item) => item.code === 'wallAxisHeel' && item.field === 'wall.axis')
        && !base.r.warnings.some((item) => item.code === 'wallAxisHeel'), 'Kippachse „Ferse aussen“: rechnet, Hinweis wallAxisHeel am Feld'));

      // --- 6 Tiefere Gleitfuge S → K unter der Schubnocke: a_N = 2.0 m, t_N = 0.2 m, flache Sohle
      // ψ = arctan(0.2/2.0) = 5.711°, l = √(2.0² + 0.2²) = 2.010 m, Keil A = ½·2.0·0.2 = 0.2 m² → G_K = 4 kN/m;
      // V = 151.25 + 2 (Nocke) + 4 = 157.25; H = E = 122.5·K (Erdwiderstand nur bis zur Spornspitze: hier 0);
      // V_d = 0.8·157.25 = 125.8 (γ_G auf der Eigenlast wie in der Sohle, Entscheid Prüfrunde 26-12);
      // N′ = V_d·cos ψ + H·sin ψ, T_d = 1.35·H·cos ψ − V_d·sin ψ, R_d = N′·tan φ/γ_φ (kein Faktor auf der Reibung)
      const key = make({ keyX: 200, keyB: 40, keyT: 20 }, { passiveFromActive: true });
      const dp = key.r.sliding.deep;
      const l = Math.hypot(2, 0.2);
      const cp = 2 / l;
      const spsi = 0.2 / l;
      const H = 122.5 * K;
      const Nd = 125.8 * cp + H * spsi;
      const Tdd = 1.35 * H * cp - 125.8 * spsi;
      const Fd = (Nd * tan30) / 1.2 / Tdd;
      checks.push(check(dp && !dp.skipped && near(dp.psi, Math.atan(0.1) * 180 / Math.PI, 1e-9) && near(dp.l, l, 1e-12) && near(dp.Gwedge, 4, 1e-9) && near(dp.V, 157.25, 1e-9)
        && near(dp.Vd, 125.8, 1e-9) && near(dp.EPassToe, 0, 1e-12) && near(dp.H, H, 1e-9) && near(dp.Hd, 1.35 * H, 1e-9) && near(dp.N, Nd, 1e-9) && near(dp.Td, Tdd, 1e-9) && near(dp.F, Fd, 1e-9),
      `tiefere Gleitfuge: ψ = 5.71°, l = ${l.toFixed(3)} m, G_K = 4 kN/m, V_d = 0.8·157.25 = 125.8, N′ = ${Nd.toFixed(2)}, T_d = ${Tdd.toFixed(2)}, F = ${Fd.toFixed(3)}`));
      checks.push(check(key.r.sliding.soleOk && key.r.sliding.F < dp.F && key.r.sliding.Fgoverning <= key.r.sliding.F && key.r.sliding.ok,
        `Gleiten mit Nocke: F_G in der Sohle ${key.r.sliding.F.toFixed(3)} kleiner als in der tieferen Fuge`));
      // Weiche Lage (φ = 10°) zwischen Sohle und Nockenunterkante, darunter wieder Sand: Nur die tiefere Fuge liegt in ihr
      const weak = make({ keyX: 210, keyB: 40, keyT: 30 }, { passiveFromActive: true }, [sand(3.5), sand(0.05, { id: 2 }), sand(0.2, { id: 3, phi: 10 }), sand(10, { id: 4 })]);
      const wd = weak.r.sliding.deep;
      checks.push(check(wd && wd.layer.nr === 3 && weak.r.sliding.sole.nr === 2 && weak.r.sliding.governing === 'deep' && near(weak.r.sliding.Fgoverning, wd.F, 1e-12) && wd.F < weak.r.sliding.F
        && weak.r.sliding.level && weak.r.sliding.ok === (weak.r.sliding.soleOk && wd.ok && weak.r.sliding.level.ok) && weak.r.sliding.level.layer.nr === 4,
      `weiche Schicht unter der Sohle: tiefere Fuge massgebend (F = ${wd ? wd.F.toFixed(3) : '?'} < Sohle ${weak.r.sliding.F.toFixed(3)})`));
      // T_d ≤ 0: ∞
      const steep = make({ keyX: 60, keyB: 40, keyT: 50 }, { passiveFromActive: true });
      checks.push(check(steep.r.sliding.deep.trivial && steep.r.sliding.deep.F === Infinity && steep.r.sliding.governing !== 'deep', 'tiefere Fuge mit T_d ≤ 0: F = ∞, sie zählt nicht'));
      // a_N = 0: keine eigene Fuge
      const atToe = make({ keyX: 0, keyB: 40, keyT: 50 }, { passiveFromActive: true });
      checks.push(check(atToe.r.ok && atToe.r.sliding.deep.skipped && atToe.r.sliding.governing !== 'deep' && Number.isFinite(atToe.r.sliding.Fgoverning),
        'Nocke an der Spornspitze (a_N = 0): tiefere Fuge entfällt'));
      // mit Wasser: U auf der Fuge zerlegt (Winkel ψ − α_s), × 1.2
      const dw = wetKey.r.sliding.deep;
      const pr = dw.psi * Math.PI / 180;
      const Vdw = 0.8 * dw.V - 1.2 * 2; // Auftrieb des Keils 0.2·10 = 2 kN/m mit γ_U (Entscheid 26.12.2026)
      checks.push(check(near(dw.U, uk.U, 1e-12) && near(dw.Vd, Vdw, 1e-9) && near(dw.N, Vdw * Math.cos(pr) + dw.H * Math.sin(pr) - 1.2 * uk.U * Math.cos(pr), 1e-9)
        && near(dw.Td, dw.Hd * Math.cos(pr) - Vdw * Math.sin(pr) + 1.2 * uk.U * Math.sin(pr), 1e-9) && near(dw.Gwedge, 0.2 * 20, 1e-9) && near(dw.buoyancy, 2, 1e-9),
      'tiefere Fuge mit Wasser: Keil G_K = 0.2·20 mit γ_G = 0.8, sein Auftrieb 0.2·10 und U mit γ_U = 1.2, normal und entlang der Fuge zerlegt'));
      // ohne Nocke: kein deep, kein governing
      checks.push(check(base.r.sliding.deep === undefined && base.r.sliding.governing === undefined, 'ohne Nocke: keine tiefere Fuge im Ergebnis'));
    }
    groups.push({ title: 'Stützmauer: Entscheide vom 08.12.2026 (Handrechnung)', checks });
  }

  // ---------- Entscheide vom 26.12.2026: waagrechte Gleitfuge auf der Höhe der Nockenunterkante, Erdwiderstand im
  // Sohldruck × 0.7 (eigene Zahlen, Handrechnung; Mauer wie oben: D = H = 3.50 m, V = 151.25 kN/m, γ = 20, φ = 30°) ----------
  {
    const checks = [];
    const mod = await import('./earth-pressure.js');
    const G1 = { bL: 60, bW: 40, bWtop: 40, bR: 150, hFL: 50, hFM: 50, hFR: 50, hW: 300, crown: 0, axis: 'toeL' };
    const sand = (h = 12, extra = {}) => ({ id: 1, side: 'active', h, gamma: 20, phi: 30, c: 0, ME: 40, ...extra });
    const make = (wall = {}, top = {}, layers = [sand()]) => {
      const m = emptyModel();
      Object.assign(m, { mode: 'wall', H: 3.5, q: 0, beta: 0, alpha: 0, delta: '2/3', continueLast: true, minPressure: false, passiveFromActive: true, ...top });
      m.layers = layers;
      m.wall = { ...defaultWall(m.H), ...G1, ...wall };
      const e = mod.computeEarthPressure(m, wallEarthPressureOptions(m));
      return collect(computeWall(m, e));
    };
    const RAD = Math.PI / 180;
    const Rf = (N, phi = 30) => (N * Math.tan(phi * RAD)) / 1.2;
    const plain = make();
    const K = plain.pressures.find((p) => !p.resisting).F / 122.5; // E = K·½·20·3.5²
    const key = { keyX: 200, keyB: 40, keyT: 20 };

    // 1 Ebene Sohle: z_UK = 3.70 m; Boden zwischen Sohle und Fuge: (2.5 − 0.4)·0.2 = 0.42 m² → G_B = 8.4 kN/m;
    // V = 151.25 + 2 (Nocke) + 8.4 = 161.65, V_d = 129.32; E = K·½·20·3.7² = 136.9·K; H_d = 1.35·E − 0.7·E_ph (nur 0.2 m tief)
    const a = make(key).sliding;
    const lv = a.level;
    const Ha = 1.35 * 136.9 * K - 0.7 * a.EPass;
    checks.push(check(lv && near(lv.depth, 3.7, 1e-9) && near(lv.l, 2.5, 1e-12) && near(lv.block.G, 8.4, 1e-9) && lv.block.faces.length === 2 && near(lv.V, 161.65, 1e-9)
      && near(lv.Nd, 129.32, 1e-9) && near(lv.N, 129.32, 1e-9) && near(lv.EAct, 136.9 * K, 1e-6) && near(lv.EPass, a.EPass, 1e-9) && a.EPass > 1 && near(lv.Hd, Ha, 1e-6) && near(lv.F, Rf(129.32) / Ha, 1e-6),
    `waagrechte Fuge: z_UK = 3.70 m, G_B = 0.42·20 = 8.4, V_d = 0.8·161.65 = 129.32, H_d = 1.35·136.9·K − 0.7·E_ph = ${Ha.toFixed(2)}, F_G,UK = ${(Rf(129.32) / Ha).toFixed(3)}`));
    checks.push(check(lv && a.governing === 'level' && near(a.Fgoverning, lv.F, 1e-12) && lv.F < a.F && lv.F < a.deep.F && a.ok === (a.soleOk && a.deep.ok && lv.ok),
      'waagrechte Fuge: Der kleinste der drei Werte ist massgebend, erfüllt nur, wenn alle drei reichen'));
    // Nocke an der Spornspitze: die Fuge gibt es auch ohne die tiefere Fuge; z_UK = 4.00 m, G_B = 2.1·0.5·20 = 21
    const toe = make({ keyX: 0, keyB: 40, keyT: 50 }).sliding;
    checks.push(check(toe.deep.skipped && toe.level && near(toe.level.depth, 4, 1e-9) && near(toe.level.block.G, 21, 1e-9) && toe.level.block.faces.every((f) => f.place === 'rear') && toe.governing === 'level',
      'waagrechte Fuge mit a_N = 0: G_B = 2.1·0.5·20 = 21 kN/m, aller Boden hinter der Nocke'));
    // Boden unter der Fuge fester (φ = 38°): Die Sohle bleibt massgebend
    const firm = make(key, {}, [sand(3.6), sand(10, { id: 2, phi: 38 })]).sliding;
    checks.push(check(firm.level && firm.level.layer.nr === 2 && firm.governing === 'sole' && near(firm.Fgoverning, firm.F, 1e-12) && firm.level.F > firm.F, 'waagrechte Fuge in festerem Boden: Die Sohle bleibt massgebend'));
    // Die Sohle reicht, die waagrechte Fuge (φ = 10°) nicht: Das Urteil ist „nicht erfüllt“
    const soft = make(key, {}, [sand(3.6), sand(10, { id: 2, phi: 10 })]).sliding;
    checks.push(check(soft.soleOk && soft.level && !soft.level.ok && !soft.ok && soft.governing === 'level' && soft.Fgoverning < 1, 'Sohle erfüllt, waagrechte Fuge nicht: Gleiten nicht erfüllt'));

    // 2 Wasser bis OK Gelände: G_B = 0.42·20 = 8.4, V = 161.65, Auftrieb U_B = 0.42·10 = 4.2, U = ½·35·2.5 + 0.8 = 44.55;
    // V_d = 0.8·161.65 − 1.2·4.2 = 124.28 → N′ = 124.28 − 1.2·44.55 = 70.82 (Auftrieb als Wasserdruck, Entscheid 26.12.2026);
    // hinten E = K·½·10·3.7² = 68.45·K, Wasser netto ½·10·3.5² + 35·0.2 = 68.25; H_d = 1.35·E + 1.2·68.25 − 0.7·E_ph
    const w = make(key, { gws: 0 }).sliding;
    const Hw = 1.35 * 68.45 * K + 1.2 * 68.25 - 0.7 * w.EPass;
    checks.push(check(w.level && near(w.level.block.G, 8.4, 1e-9) && near(w.level.V, 161.65, 1e-9) && near(w.level.buoyancy, 4.2, 1e-9) && near(w.level.Nd, 124.28, 1e-9) && near(w.level.U, 44.55, 1e-9) && near(w.level.N, 70.82, 1e-9) && near(w.level.EWater, 68.25, 1e-9)
      && near(w.level.Hd, Hw, 1e-6) && near(w.level.F, Rf(70.82) / Hw, 1e-6),
    `waagrechte Fuge mit Wasser: N′ = 0.8·161.65 − 1.2·(4.2 + 44.55) = 70.82, E_w = 61.25 + 7 = 68.25, F_G,UK = ${(Rf(70.82) / Hw).toFixed(3)}`));

    // 3 Geneigte Sohle 5°, Nocke bei a_N = 1.0 m, 40 × 30 cm: Δz_UK = 1.4·tan 5° + 0.3; Boden = Rechteck b·Δz_UK − Sohlkeil
    // ½·b²·tan α_s − Nocke 0.4·0.3
    const t5 = Math.tan(5 * RAD);
    const inc = make({ keyX: 100, keyB: 40, keyT: 30, soleAngle: 5 }).sliding.level;
    const dz = 1.4 * t5 + 0.3;
    checks.push(check(inc && !inc.atHeel && near(inc.depth, 3.5 + dz, 1e-9) && near(inc.block.A, 2.5 * dz - (2.5 * 2.5 * t5) / 2 - 0.12, 1e-9) && ['front', 'under', 'rear'].every((p) => inc.block.faces.some((f) => f.place === p))
      && near(inc.EAct, 10 * K * (3.5 + dz) ** 2, 1e-6),
    `waagrechte Fuge, geneigte Sohle: Δz_UK = (a_N + b_N)·tan α_s + t_N = ${dz.toFixed(3)} m, A_B = ${(2.5 * dz - (2.5 * 2.5 * t5) / 2 - 0.12).toFixed(3)} m²`));
    // Sohle 10°, Nocke vorn und kurz: Die Ferse reicht tiefer als die Nocke, die Fuge läuft unter ihr durch
    const low = make({ keyX: 0, keyB: 40, keyT: 10, soleAngle: 10 }).sliding.level;
    checks.push(check(low && low.atHeel && near(low.depth, 3.5 + 2.5 * Math.tan(10 * RAD), 1e-9), 'waagrechte Fuge: Reicht die Ferse tiefer als die Nocke, liegt die Fuge auf ihrer Höhe'));

    // Geneigte Sohle ohne Nocke (Entscheid 26.12.2026): Fuge auf der Höhe der Ferse, Δz = 2.5·tan α_s; Keil ½·2.5·Δz·20; Erddruck bis
    // zur Ferse wie in der Sohle (E = 10·K·(3.5 + Δz)²), Erdwiderstand nur auf Δz; R_d = 0.8·(V + G_B)·tan φ/1.2
    for (const deg of [3, 8]) {
      const s = make({ soleAngle: deg }).sliding;
      const z = 2.5 * Math.tan(deg * RAD);
      const Gb = 25 * z;
      const Hh = 1.35 * 10 * K * (3.5 + z) ** 2 - 0.7 * s.level.EPass;
      checks.push(check(s.level.atHeel && s.deep === undefined && near(s.level.depth, 3.5 + z, 1e-9) && s.level.block.faces.length === 1 && s.level.block.faces[0].place === 'sole' && near(s.level.block.G, Gb, 1e-6)
        && near(s.level.V, s.N + Gb, 1e-6) && near(s.level.EAct, s.EAct, 1e-9) && s.level.EPass > 0 && s.EPass === 0 && near(s.level.Hd, Hh, 1e-6) && near(s.level.F, Rf(0.8 * (s.N + Gb)) / Hh, 1e-6)
        && s.governing === (s.level.F < s.F ? 'level' : 'sole') && near(s.Fgoverning, Math.min(s.F, s.level.F), 1e-12) && s.ok === (s.soleOk && s.level.ok),
      `geneigte Sohle ${deg}° ohne Nocke: waagrechte Fuge an der Ferse, G_B = ${Gb.toFixed(2)}, F_G,UK = ${s.level.F.toFixed(3)} neben F_G,Sohle = ${s.F.toFixed(3)}`));
    }

    // 4 Kohäsion der Schicht an der Fuge nur mit dem Haken; ganz gedrückte Sohle: auf der ganzen Breite b
    const clay = [sand(3.6), sand(10, { id: 2, phi: 25, c: 6 })];
    const on = make({ ...key, slidingCohesion: true }, {}, clay).sliding.level;
    const off = make(key, {}, clay).sliding.level;
    checks.push(check(on && off && near(on.Rcohesion, (6 * 2.5) / 1.5, 1e-9) && off.Rcohesion === 0 && near(on.Rfriction, Rf(on.N, 25), 1e-9) && near(on.Rd, on.Rfriction + 10, 1e-9), 'waagrechte Fuge: φ und c der Schicht an der Fuge, c·b/γ_c nur mit dem Haken'));

    // Klaffende Sohle: c nur auf der gedrückten Breite b_c wie in der Sohle, bei geneigter Sohle waagrecht gemessen (b_c·cos α_s)
    for (const deg of [0, 4]) {
      const s = make({ keyX: 40, keyB: 20, keyT: 20, bR: 20, soleAngle: deg, slidingCohesion: true }, {}, [sand(12, { c: 3, phi: 25 })]).sliding;
      const bc = s.cohesionWidth.L * Math.cos(deg * RAD);
      checks.push(check(!s.cohesionWidth.full && bc > 0 && bc < 1.1 && near(s.level.bc, bc, 1e-12) && near(s.level.Rcohesion, (3 * bc) / 1.5, 1e-9),
        `waagrechte Fuge, klaffende Sohle ${deg}°: c nur auf b_c = ${bc.toFixed(3)} m statt 1.20 m`));
    }

    // Tiefere Fuge bei klaffender Sohle: c nur auf dem Teil l_c unter der gedrückten Breite (Entscheid 26.12.2026)
    for (const deg of [0, 4]) {
      const s = make({ keyX: 80, keyB: 20, keyT: 30, bR: 20, soleAngle: deg, slidingCohesion: true }, {}, [sand(12, { c: 3, phi: 22 })]).sliding;
      const [k, bc] = [s.deep, s.cohesionWidth.L * Math.cos(deg * RAD)];
      const psi = Math.atan((0.8 * Math.tan(deg * RAD) + 0.3) / 0.8);
      checks.push(check(!s.cohesionWidth.full && !k.heelSide && bc > 0.05 && bc < 0.8 && near(k.l, 0.8 / Math.cos(psi), 1e-9) && near(k.lc, bc / Math.cos(psi), 1e-9) && near(k.Rcohesion, (3 * bc) / Math.cos(psi) / 1.5, 1e-9) && near(k.Rd, k.Rfriction + k.Rcohesion, 1e-9),
        `tiefere Fuge, klaffende Sohle ${deg}°: c nur auf l_c = b_c·cos α_s/cos ψ = ${k.lc.toFixed(3)} m statt l = ${k.l.toFixed(3)} m`));
    }
    {
      // Nocke ganz unter der gedrückten Breite: ganze Länge l; ganz gedrückte Sohle ebenso
      const near0 = make({ keyX: 15, keyB: 20, keyT: 30, bR: 20, slidingCohesion: true }, {}, [sand(12, { c: 3, phi: 25 })]).sliding;
      const wide = make({ ...key, slidingCohesion: true }, {}, [sand(12, { c: 6, phi: 25 })]).sliding;
      checks.push(check(!near0.cohesionWidth.full && near0.cohesionWidth.L > 0.15 && near0.deep.lc === near0.deep.l && near(near0.deep.Rcohesion, (3 * Math.hypot(0.15, 0.3)) / 1.5, 1e-9)
        && wide.cohesionWidth.full && wide.deep.lc === wide.deep.l && near(wide.deep.Rcohesion, (6 * Math.hypot(2, 0.2)) / 1.5, 1e-9), 'tiefere Fuge: Ist die Sohle über ihr gedrückt, zählt c auf der ganzen Länge l'));
      // Langer Sporn, bindiger Boden ohne Schub: Die Sohle ist hinten gedrückt, vorn klafft sie
      const heel = (x, deg) => make({ bL: 220, bR: 0, hFL: 30, hFM: 30, hFR: 30, hW: 320, keyX: x, keyB: 20, keyT: 30, soleAngle: deg, slidingCohesion: true }, {}, [sand(12, { c: 40, phi: 20 })]).sliding;
      const [h0, h4, off] = [heel(200, 0), heel(200, 4), heel(20, 0)];
      const lh = (s, deg) => (2 - (2.6 - s.cohesionWidth.L * Math.cos(deg * RAD))) / Math.cos(s.deep.psi * RAD);
      checks.push(check(!h0.cohesionWidth.full && h0.cohesionWidth.xR > 1.3 && h0.deep.heelSide && h0.deep.lc > 0.1 && h0.deep.lc < h0.deep.l && near(h0.deep.lc, lh(h0, 0), 1e-9) && near(h4.deep.lc, lh(h4, 4), 1e-9)
        && near(h0.deep.Rcohesion, (40 * h0.deep.lc) / 1.5, 1e-9), `tiefere Fuge, Sohle nur hinten gedrückt (b_c = ${h0.cohesionWidth.L.toFixed(3)} m): l_c = (a_N − (b − b_c))/cos ψ = ${h0.deep.lc.toFixed(3)} m`));
      checks.push(check(off.deep.heelSide && off.deep.lc === 0 && off.deep.Rcohesion === 0 && off.cohesionWidth.L > 0, 'tiefere Fuge ganz unter dem klaffenden Teil: l_c = 0, keine Kohäsion'));
      // eigenes Beispiel, in dem das Urteil kippt: bindige Schicht nur unter der Sohle
      const turn = make({ keyX: 120, keyB: 20, keyT: 40, bL: 110, bR: 0, slidingCohesion: true }, {}, [sand(3.5), sand(10, { id: 2, phi: 22, c: 25 })]).sliding;
      const before = (turn.deep.Rfriction + (25 * turn.deep.l) / 1.5) / turn.deep.Td;
      checks.push(check(turn.F > 1 && turn.level.F > 1 && before > 1 && turn.deep.F < 1 && turn.governing === 'deep' && !turn.ok, `tiefere Fuge in bindigem Boden: F_G,N = ${turn.deep.F.toFixed(2)} ✗ statt ${before.toFixed(2)} ✓ mit c auf der ganzen Länge l`));
    }

    // Schichtgrenze genau auf der Höhe der Fuge (Gegenprüfung 26.12.2026): Es gleitet in der schwächeren Schicht, ob sie oben oder unten liegt
    const zKey = make(key).sliding.level.depth;
    const at = (h, up, down, wall = {}) => make({ ...key, ...wall }, {}, [sand(h, up), sand(10, { id: 2, ...down })]).sliding;
    const [weakSoil, firmSoil] = [{ phi: 22 }, { phi: 35 }];
    const [upper, lower, deeper] = [at(zKey, weakSoil, firmSoil), at(zKey, firmSoil, weakSoil), at(zKey + 0.01, weakSoil, firmSoil)];
    checks.push(check(upper.level.layer.nr === 1 && upper.level.border.nr === 2 && near(upper.level.Rd, Rf(upper.level.N, 22), 1e-9) && near(upper.level.border.Rd, Rf(upper.level.N, 35), 1e-9) && near(upper.level.F, deeper.level.F, 1e-6) && deeper.level.border === undefined
      && lower.level.layer.nr === 2 && lower.level.border.nr === 1 && near(lower.level.Rd, Rf(lower.level.N, 22), 1e-9),
    `waagrechte Fuge auf der Schichtgrenze z = ${zKey.toFixed(2)} m: Die schwächere Schicht zählt, F_G,UK = ${upper.level.F.toFixed(3)} wie bei der Grenze 1 cm tiefer`));
    const cohesive = at(zKey, { phi: 20, c: 30 }, { phi: 30 }, { slidingCohesion: true });
    const frictionOnly = at(zKey, { phi: 20, c: 30 }, { phi: 30 });
    checks.push(check(near(cohesive.level.Rd, Math.min(Rf(cohesive.level.N, 20) + (30 / 1.5) * cohesive.level.bc, Rf(cohesive.level.N, 30)), 1e-9) && frictionOnly.level.layer.nr === 1 && at(zKey, weakSoil, weakSoil).level.border === undefined,
      'Schichtgrenze in der Fuge: verglichen wird der ganze Widerstand (Reibung und Kohäsion mit dem Haken); gleiche Schichten: kein Hinweis'));

    // 5 Schichten reichen nur bis zur Sohle und die unterste läuft nicht weiter: dieselbe Meldung wie am Wandfuss
    const short = make(key, { continueLast: false }, [sand(3.5)]);
    checks.push(check(!short.ok && short.errors.some((item) => /ProfileShort$/.test(item.code)), 'waagrechte Fuge: zu kurzes Schichtprofil gibt die Meldung vom Wandfuss'));
    checks.push(check(plain.sliding.level === undefined && plain.sliding.governing === undefined, 'ohne Nocke, ebene Sohle: keine waagrechte Fuge im Ergebnis'));

    // 6 Sohldruck: Erdwiderstand × 0.7. Mauer 1.0 m eingebunden (H = 2.50, D = 3.50), E_ph = K_p·½·20·1.0² mit Hebel ⅓ m;
    // M um die Spornspitze = 220.5625 − 122.5·K·3.5/3 + 0.7·E_ph/3, N = 151.25 (Boden auf dem Sporn: keiner)
    const deepWall = { hW: 300 };
    const emb = make(deepWall, { H: 2.5 });
    const Ep = emb.sliding.EPass;
    const sp = emb.soilPressure;
    const xR = sp.Mv.total / sp.N + (-122.5 * K * (3.5 / 3) + (0.7 * Ep) / 3) / sp.N;
    checks.push(check(Ep > 20 && sp.passiveFactor === 0.7 && near(sp.MhResisting, (0.7 * Ep) / 3, 1e-6) && near(sp.xR, xR, 1e-6) && near(emb.sliding.Hk, 122.5 * K - 0.7 * Ep, 1e-6),
      `Sohldruck: M_H und H_k mit 0.7·E_ph (E_ph = ${Ep.toFixed(2)} kN/m), x_R = ${xR.toFixed(3)} m`));
    const withQ = make(deepWall, { H: 2.5, q: 20, qCategory: 'Q1' }).soilPressure;
    checks.push(check(withQ.cases && ['withQ', 'withoutQ'].every((k) => near(withQ.cases[k].MhResisting, (0.7 * Ep) / 3, 1e-6)) && near(withQ.cases.withoutQ.xR, xR, 1e-6), 'Sohldruck mit und ohne q: derselbe Wert 0.7·E_ph'));
    const sl5 = make({ ...deepWall, soleAngle: 5 }, { H: 2.5 });
    checks.push(check(near(sl5.sliding.Hk, sl5.sliding.EAct - 0.7 * sl5.sliding.EPass, 1e-9) && near(sl5.soilPressure.H, sl5.sliding.Hk, 1e-9)
      && near(sl5.soilPressure.N, sl5.soilPressure.V * Math.cos(5 * RAD) + sl5.sliding.Hk * Math.sin(5 * RAD), 1e-9), 'geneigte Sohle: N′ im Gleiten und im Sohldruck mit H_k = E_ah − 0.7·E_ph'));

    // 7 Erdwiderstand höchstens so gross wie der Schub (H_k ≥ 0): Mauer 2.0 m eingebunden (H = 1.50, D = 3.50), 0.7·E_ph > E_ah =
    // 122.5·K. Es zählt E_ph,k = E_ah mit dem Hebel 2.0/3: M_H = E_ah·(2.0 − 3.5)/3, H_k = 0. Gleiten und Kippen behalten 0.7·E_ph
    const Ea = 122.5 * K;
    const cut = make(deepWall, { H: 1.5 });
    const limits = (item) => item.passive || {}; // fehlt am alten Stand: rot statt Abbruch
    const [cs, cp] = [cut.sliding, cut.soilPressure];
    const xCut = cp.Mv.total / cp.N + (Ea * (2 - 3.5)) / 3 / cp.N;
    checks.push(check(0.7 * cs.EPass > Ea * 1.2 && limits(cp).limited && near(limits(cp).used, Ea, 1e-6) && near(cp.passiveFactor, Ea / cs.EPass, 1e-9) && cp.H === 0 && cs.Hk === 0 && near(cp.Mh, (Ea * (2 - 3.5)) / 3, 1e-6) && near(cp.xR, xCut, 1e-6),
      `Sohldruck: E_ph nur bis H_k = 0 (0.7·E_ph = ${(0.7 * cs.EPass).toFixed(1)}, E_ah = ${Ea.toFixed(1)} kN/m), x_R = ${xCut.toFixed(3)} m`));
    const full = cp.Mv.total - (Ea * 3.5) / 3 + (0.7 * cs.EPass * 2) / 3; // Moment mit 0.7·E_ph, wie es vorher stand
    checks.push(check(near(cs.Hd, 1.35 * Ea - 0.7 * cs.EPass, 1e-6) && Math.abs(full / cp.N - cp.xR) > 0.05, 'H_d rechnet weiter mit 0.7·E_ph'));
    // 8 dieselbe Grenze beim Kippen (zweiter Entscheid vom 26.12.2026): E_ph,k = E_ah mit dem Hebel 2.0/3, haltend dazu
    // 0.9·(220.5625 + 5.4), 5.4 = Boden auf dem Sporn 20·0.6·1.5·0.3 (1.0 m eingebunden: 20·0.6·0.5·0.3 = 1.8)
    const [Mg, Mg1] = [220.5625 + 5.4, 220.5625 + 1.8];
    const FK = (0.9 * Mg + (Ea * 2) / 3) / (1.35 * Ea * (3.5 / 3));
    checks.push(check(near(cut.tipping.gammaPassive, Ea / cs.EPass, 1e-9) && near(cut.tipping.S, FK, 1e-6) && emb.tipping.gammaPassive === 0.7 && near(emb.tipping.MstabDesign, 0.9 * Mg1 + (0.7 * Ep) / 3, 1e-6),
      `Kippen: E_ph nur bis zum Schub (F_K = ${FK.toFixed(3)}), nicht begrenzt weiter 0.7·E_ph`));
    // mit q zählt der Schub mit q (E_aq = K·q·3.5 mit Hebel 1.75 und γ_Q = 1.5)
    const Eq = K * 2 * 3.5;
    const cutQ = make(deepWall, { H: 1.5, q: 2, qCategory: 'Q1' }).tipping;
    checks.push(check(near(cutQ.S, (0.9 * Mg + ((Ea + Eq) * 2) / 3) / (1.35 * Ea * (3.5 / 3) + 1.5 * Eq * 1.75), 1e-6), 'Kippen: Grenze mit dem Schub aus Boden und Auflast'));
    // tiefe Nocke (H = 3.0, 0.5 m eingebunden, Nocke 1.5 m): Der Erdwiderstand reicht 2.0 m tief, sein Hebel ist 0.5 − 2/3·2.0 =
    // −0.833 m. Er kippt, darum zählt der Schub mit Lastfaktoren (dritter Entscheid vom 26.12.2026): E_ph,d = 1.35·E_ah; stärkerer
    // Boden vorn ändert dann nichts mehr
    const front = (phi) => ({ id: 2, side: 'passive', h: 8, gamma: 20, phi, c: 0, ME: null });
    const [weak, stiff] = [30, 38].map((phi) => make({ ...deepWall, keyX: 60, keyB: 40, keyT: 150 }, { H: 3, passiveFromActive: false }, [sand(), front(phi)]).tipping);
    const FKkey = (0.9 * weak.stabRaw + 1.35 * Ea * (0.5 - 4 / 3)) / (1.35 * Ea * (3.5 / 3));
    checks.push(check(near(weak.S, FKkey, 1e-6) && FKkey > 1 && near(stiff.S, weak.S, 1e-9) && stiff.passiveRaw < 1.3 * weak.passiveRaw, `Kippen, tiefe Nocke: E_ph kippt höchstens mit dem Schub samt Lastfaktoren (F_K = ${FKkey.toFixed(3)}), stärkerer Boden vorn ändert nichts`));
    // mit q und Kohäsion: H_d,dst = 1.35·(E_ah − E_c) + 1.5·E_aq mit E_ah = ½·K·20·3.5², E_aq = K·q·3.5, E_c aus den Druckanteilen;
    // Sohldruck und H_k bleiben beim Schub ohne Lastfaktoren
    const deepKey = { ...deepWall, keyX: 60, keyB: 40, keyT: 150 };
    const all = make(deepKey, { H: 3, q: 10, qCategory: 'Q1', passiveFromActive: false }, [{ ...sand(), c: 2 }, front(38)]);
    const forceOf = (test) => all.pressures.filter(test).reduce((sum, p) => sum + Math.abs(p.F), 0);
    const [Eq10, Ec] = [forceOf((p) => p.type === 'surcharge' && !p.resisting), forceOf((p) => p.type === 'cohesion' && p.side === 'active')];
    const Esoil = forceOf((p) => !p.resisting) - Eq10;
    const HdDst = 1.35 * (Esoil - Ec) + 1.5 * Eq10;
    const tAll = all.tipping;
    checks.push(check(near(Eq10, K * 10 * 3.5, 1e-6) && Ec > 1 && near(tAll.passive.thrust, HdDst, 1e-6) && near(tAll.gammaPassive, HdDst / tAll.passive.EPass, 1e-9) && near(tAll.MstabDesign, 0.9 * tAll.stabRaw + (HdDst / tAll.passive.EPass) * tAll.passiveRaw, 1e-6)
      && near(all.sliding.passiveK.used, Esoil + Eq10 - Ec, 1e-6) && !all.sliding.passiveK.design, `Kippen, tiefe Nocke mit q und c: E_ph,d = 1.35·(E_ah − E_c) + 1.5·E_aq = ${HdDst.toFixed(2)} kN/m, Sohldruck ohne Lastfaktoren`));
    // kippt er, zählt er ohne 0.7 (vierter Entscheid vom 26.12.2026): ganz, solange E_ph ≤ H_d,dst; F_K springt bei ΣM_p = 0 nicht
    let [whole, over] = [0, 0];
    let badKey = 0;
    let last = null;
    for (let keyT = 0; keyT <= 150; keyT += 1) {
      const w = make({ ...deepWall, keyX: 60, keyB: 40, keyT }, { H: 3, passiveFromActive: false }, [sand(), front(30)]);
      const [t, p] = [w.tipping, w.tipping.passive];
      const [soft, hard] = [w.sliding.passiveK.thrust, w.sliding.passiveK.thrust * 1.35];
      const want = t.passiveRaw < 0 ? Math.min(1, hard / p.EPass) : Math.min(0.7, soft / p.EPass);
      if (!near(t.gammaPassive, want, 1e-9) || Boolean(p.design) !== t.passiveRaw < 0) badKey += 1;
      if (t.passiveRaw < 0 && p.EPass <= hard) whole += 1;
      if (t.passiveRaw < 0 && p.EPass > hard) over += 1;
      if (last !== null && keyT > 1 && Math.abs(t.S - last) > 0.06) badKey += 1;
      last = t.S;
    }
    checks.push(check(badKey === 0 && over > 10, `Kippen, Nocke 0 bis 1.5 m: ohne 0.7 und mit Lastfaktoren nur bei ΣM_p < 0, F_K ohne Sprung (${badKey} Fehler, ${whole} ganz, ${over} begrenzt)`));
    // hohe Mauer, schwacher Boden vorn (φ = 15°): E_ph < H_d,dst, der kippende Erdwiderstand zählt ganz statt mit 0.7
    const tall = make({ ...deepWall, hW: 450, keyX: 60, keyB: 40, keyT: 150 }, { H: 4.5, passiveFromActive: false }, [sand(), front(15)]).tipping;
    checks.push(check(tall.passiveRaw < 0 && !tall.passive.limited && tall.gammaPassive === 1 && near(tall.MstabDesign, 0.9 * tall.stabRaw + tall.passiveRaw, 1e-6) && near(tall.passive.used, tall.passive.EPass, 1e-9),
      `Kippen, hohe Mauer mit tiefer Nocke: M_stb,d = 0.9·ΣM_stb + 1.0·ΣM_p = ${tall.MstabDesign.toFixed(2)} kNm/m`));
    // ohne q ist der Schub kleiner: Dort greift die Grenze früher, je Fall mit seinem Anteil. E_aq = K·q·3.5, Hebel 1.75
    const both = make(deepWall, { H: 1.5, q: 2, qCategory: 'Q1' }).soilPressure.cases;
    const only = make(deepWall, { H: 2, q: 40, qCategory: 'Q1' }).soilPressure.cases; // 1.5 m eingebunden: mit q 0.7·E_ph, ohne q begrenzt
    checks.push(check(limits(both.withQ).limited && near(limits(both.withQ).used, Ea + K * 2 * 3.5, 1e-6) && near(limits(both.withoutQ).used, Ea, 1e-6) && near(both.withoutQ.xR, xCut, 1e-6)
      && !limits(only.withQ).limited && only.withQ.passiveFactor === 0.7 && only.withQ.H > 0 && limits(only.withoutQ).limited && only.withoutQ.H === 0 && near(only.withoutQ.Mh, (Ea * (1.5 - 3.5)) / 3, 1e-6), 'Grenze H_k = 0 für mit und ohne q getrennt'));
    // geneigte Sohle: N′ ohne Anteil aus H_k
    const cut5 = make({ ...deepWall, soleAngle: 5 }, { H: 1.5 });
    checks.push(check(cut5.sliding.Hk === 0 && near(cut5.sliding.Nnormal, 0.8 * cut5.sliding.N * Math.cos(5 * RAD), 1e-9) && near(cut5.soilPressure.N, cut5.soilPressure.V * Math.cos(5 * RAD), 1e-9), 'geneigte Sohle, H_k = 0: N′ = V·cos α_s im Gleiten und im Sohldruck'));
    // über alle Einbindetiefen: H_k nie negativ, ohne Sprung an der Grenze; mit H_k > 0 der Faktor 0.7
    let [bad, before, seen] = [0, null, new Set()];
    for (let H = 3.4; H >= 0.8; H = Math.round((H - 0.02) * 100) / 100) {
      const s = make(deepWall, { H }).soilPressure;
      const cutHere = Boolean(limits(s).limited);
      seen.add(cutHere);
      if (s.H < 0 || (s.H > 1e-9) === cutHere || (!cutHere && s.passiveFactor !== 0.7) || (before !== null && Math.abs(s.xR - before) > 0.02) || make(deepWall, { H }).tipping.gammaPassive !== s.passiveFactor) bad += 1;
      before = s.xR;
    }
    checks.push(check(!bad && seen.size === 2, `H_k ≥ 0 bei jeder Einbindetiefe, x_R ohne Sprung, Kippen mit demselben Anteil (${bad} Fehler)`));
    // tiefere Fuge unter der Nocke: H_k mit dem Erdwiderstand bis zur Spornspitze, auch nie unter 0
    const cutKey = make({ ...deepWall, keyX: 60, keyB: 40, keyT: 60 }, { H: 1.5 }).sliding;
    checks.push(check(cutKey.Hk === 0 && cutKey.deep.EPassToe > 0 && cutKey.EAct < 0.7 * cutKey.deep.EPassToe && cutKey.deep.H === 0 && near(cutKey.deep.Hd, cutKey.Hd + 0.7 * (cutKey.EPass - cutKey.deep.EPassToe), 1e-9), 'tiefere Fuge: H_k = max(0, …), H_d unverändert'));
    groups.push({ title: 'Stützmauer: Entscheide vom 26.12.2026 (Handrechnung)', checks });
  }

  // ---------- Entscheide der Prüfrunde 26-12: γ_G = 0.8 auf der Eigenlast beim Gleiten; Erdwiderstand mit Schubnocke beim
  // Kippen vorzeichenrichtig (eigene Zahlen, Handrechnung) ----------
  {
    const checks = [];
    const RAD = Math.PI / 180;
    const tan30 = Math.tan(30 * RAD);
    // 1a Ebene Sohle ohne U: N = 250, E = 80 (nichts hält), φ = 30°, γ_φ = 1.2. N_d = 0.8·250 = 200 = N′;
    // R_d = 200·tan 30°/1.2 = 96.225; H_d = 1.35·80 = 108; F_G = 96.225/108 = 0.891 – gleich wie mit 0.8 auf N·tan φ
    const a = wallSlidingValues({ N: 250, EAct: 80, EPass: 0, phi: 30, cDotL: 0, gammaE: 1.35, gammaPhi: 1.2 });
    checks.push(check(a.gammaG === 0.8 && near(a.Nd, 200, 1e-12) && near(a.Nnormal, 200, 1e-12) && near(a.numerator, 96.22504, 1e-5) && near(a.Td, 108, 1e-12)
      && near(a.F, 0.89097, 1e-5) && near(a.F, (0.8 * 250 * tan30) / 1.2 / 108, 1e-12),
    `γ_G ebene Sohle: N_d = 0.8·250 = 200, R_d = 96.225, F_G = ${a.F.toFixed(3)} (wie früher 0.8·N·tan φ)`));
    // 1b Ebene Sohle mit U = 20: N′ = N_d − 1.2·U = 200 − 24 = 176 (früher 0.8·(250 − 24) = 180.8); F_G = 176·tan 30°/1.2/108 = 0.784
    const b = wallSlidingValues({ N: 250, EAct: 80, EPass: 0, phi: 30, cDotL: 0, gammaE: 1.35, gammaPhi: 1.2, U: 20 });
    checks.push(check(near(b.Nd, 200, 1e-12) && near(b.Ud, 24, 1e-12) && near(b.Nnormal, 176, 1e-12) && near(b.F, 0.78406, 1e-5),
      `γ_G mit Sohlwasserdruck: N′ = 0.8·250 − 1.2·20 = 176 (nicht 0.8·(250 − 24) = 180.8), F_G = ${b.F.toFixed(3)}`));
    // 1c Geneigte Sohle α_s = 6°: N_d = 200, H = 80 (charakteristisch), H_d = 108;
    // N′ = 200·cos 6° + 80·sin 6° = 198.904 + 8.362 = 207.267; T_d = 108·cos 6° − 200·sin 6° = 107.408 − 20.906 = 86.503;
    // R_d = 207.267·tan 30°/1.2 = 99.721; F_G = 99.721/86.503 = 1.153 (früher mit 0.8 nur auf der Reibung: 1.217)
    const c = wallSlidingValues({ N: 250, EAct: 80, EPass: 0, phi: 30, cDotL: 0, gammaE: 1.35, gammaPhi: 1.2, soleAngle: 6 });
    checks.push(check(c.inclined && near(c.Nd, 200, 1e-12) && near(c.Hk, 80, 1e-12) && near(c.Nnormal, 207.26666, 1e-5) && near(c.Td, 86.50267, 1e-5)
      && near(c.numerator, 99.72122, 1e-5) && near(c.F, 1.15281, 1e-5),
    `γ_G geneigte Sohle 6°: N′ = 0.8·V·cos + H·sin = 207.27, T_d = H_d·cos − 0.8·V·sin = 86.50, F_G = ${c.F.toFixed(3)}`));
    // 1d Tiefere Fuge ψ = 10°: V = 200 (Eigenlast mit Keil), H = 60, H_d = 81, l = 2 m. V_d = 0.8·200 = 160;
    // N′ = 160·cos 10° + 60·sin 10° = 157.569 + 10.419 = 167.988; T_d = 81·cos 10° − 160·sin 10° = 79.769 − 27.784 = 51.986;
    // R_d = 167.988·tan 30°/1.2 = 80.823 (kein Faktor auf der Reibung); F = 80.823/51.986 = 1.555
    const d = wallDeepSlidingValues({ V: 200, H: 60, Hd: 81, psi: 10, l: 2, phi: 30, gammaPhi: 1.2 });
    checks.push(check(d.gammaG === 0.8 && near(d.Vd, 160, 1e-12) && near(d.N, 167.98813, 1e-5) && near(d.Td, 51.98572, 1e-5) && near(d.Rd, 80.82333, 1e-5) && near(d.F, 1.55472, 1e-5),
      `γ_G in der tieferen Fuge: V_d = 0.8·200 = 160, N′ = 167.99, T_d = 51.99, F = ${d.F.toFixed(3)}`));

    // 2 Kippen mit Schubnocke, eigener Fall mit dem echten Erddruck: Fundament 250 × 50 cm, Wand 40 × 300 cm, Sporn 60,
    // Ferse 150 → D = 3.50 m; vorn H = 3.00 m (T = 0.50 m), Nocke a_N = 60, b_N = 40, t_N = 50 cm. Passiv aus dem aktiven
    // Boden (γ = 20, φ = 30°): Dreieck von z = 3.0 bis zur Nockenunterkante 4.0 (h = 1 m), E_p = ½·K_p·20·1², Angriff in
    // z = 3.667, Hebel 3.5 − 3.667 = −⅙ m → ΣM_p = −E_p/6. Geteilt an der Kippachse (z = 3.5, e(s) = 2·E_p·s):
    // über der Achse ∫₀^0.5 2·E_p·s·(0.5 − s) ds = 2·E_p·(0.0625 − 0.041667) = +E_p/24 (hält),
    // darunter −E_p/6 − E_p/24 = −5·E_p/24 (kippt). F_K = (0.9·ΣM_stb + 0.7·ΣM_p) / (1.35·E·3.5/3).
    let mod = null;
    try {
      mod = await import('./earth-pressure.js');
    } catch {
      mod = null;
    }
    if (!mod || typeof mod.computeEarthPressure !== 'function') {
      checks.push(check(true, 'earth-pressure.js noch nicht vorhanden – übersprungen'));
    } else {
      const G1 = { bL: 60, bW: 40, bWtop: 40, bR: 150, hFL: 50, hFM: 50, hFR: 50, hW: 300 };
      const make = (wall = {}, top = {}) => {
        const m = emptyModel();
        Object.assign(m, { mode: 'wall', H: 3.0, q: 0, beta: 0, alpha: 0, delta: '2/3', continueLast: true, minPressure: false, passiveFromActive: true, ...top });
        m.layers = [{ id: 1, side: 'active', h: 12, gamma: 20, phi: 30, c: 0, ME: 40 }];
        m.wall = { ...defaultWall(m.H), crown: 0, axis: 'toeL', ...G1, ...wall };
        const e = mod.computeEarthPressure(m, wallEarthPressureOptions(m));
        return { m, e, r: collect(computeWall(m, e)) };
      };
      const key = make({ keyX: 60, keyB: 40, keyT: 50 });
      const Kp = key.e.passive.parts[0].K;
      const K = key.e.active.parts[0].K;
      const Ep = 0.5 * Kp * 20 * 1 * 1;
      const E = 0.5 * K * 20 * 3.5 * 3.5;
      // Gewichte um die Spornspitze: Fundament 25·1.25·1.25, Wand 25·1.2·0.8, Nocke 25·0.2·0.8, Boden 90·1.75
      const Mst = 25 * (1.25 * 1.25 + 1.2 * 0.8 + 0.2 * 0.8) + 90 * 1.75;
      const t = key.r.tipping;
      checks.push(check(key.r.ok && key.r.moments.passiveSigned && t.passiveSigned && near(key.r.sliding.EPass, Ep, 1e-6) && near(t.stabRaw, Mst, 1e-6)
        && near(t.passiveRaw, -Ep / 6, 1e-6) && near(t.passiveAboveRaw, Ep / 24, 1e-6) && near(t.passiveBelowRaw, (-5 * Ep) / 24, 1e-6),
      `Nocke, Kippen: ΣM_p = −E_p/6 = ${(-Ep / 6).toFixed(3)} kNm/m aus +E_p/24 = ${(Ep / 24).toFixed(3)} über und −5·E_p/24 = ${((-5 * Ep) / 24).toFixed(3)} unter der Kippachse`));
      // Er kippt im Ganzen: ohne 0.7 (Entscheid 26.12.2026), E_p ist kleiner als der Schub 1.35·E_ah
      const FK = (0.9 * Mst - Ep / 6) / (1.35 * E * 3.5 / 3);
      checks.push(check(Ep < 1.35 * E && near(t.MstabDesign, 0.9 * Mst - Ep / 6, 1e-6) && near(t.S, FK, 1e-6) && t.S < (0.9 * Mst) / (1.35 * E * 3.5 / 3),
        `Nocke, Kippen: negatives ΣM_p mindert die haltenden Momente (× 1.0), F_K = ${FK.toFixed(3)}`));
      // Ohne Nocke bleibt alles wie heute: Dreieck nur bis zur Sohle (z = 3.0 … 3.5), ganz über der Achse, ΣM_p = E_p′·⅙ > 0
      const plain = make();
      const Ep0 = 0.5 * Kp * 20 * 0.5 * 0.5;
      checks.push(check(plain.r.ok && !plain.r.moments.passiveSigned && plain.r.tipping.passiveAboveRaw === undefined && near(plain.r.tipping.passiveRaw, Ep0 * (0.5 / 3), 1e-6),
        'ohne Nocke: ΣM_p wie bisher (Erdwiderstand über der Sohle hält), keine Teilung an der Achse'));
    }
    groups.push({ title: 'Stützmauer: Entscheide der Prüfrunde 26-12 (Handrechnung)', checks });
  }

  // ---------- Rechenprüfung 26.12.2026: Erdgewicht an ungewöhnlichen Formen, je mit der Fläche von Hand ----------
  {
    const checks = [];
    const tan = (deg) => Math.tan((deg * Math.PI) / 180);
    const front = [{ h: 5, gamma: 18, phi: 30, K: 3 }];
    // Erddruck auf den Wandrücken, Gelände fällt: Über dem Gelände ist keine Erde (vorher zählte sie bis OK Gelände an der Wand)
    for (const beta of [-14, 0, 14]) {
      const r = run(wallCase({ H: 4, beta, layers: SAND, wall: { ...RECT, pressureOn: 'back' } }));
      const A = 2 * 4 + (beta < 0 ? 0.5 * 2 * 2 * tan(beta) : 0);
      checks.push(check(r.ok && near(r.earthLoads.active.G, 20 * A, 1e-6), `Wandrücken, β = ${beta}°: G = 20·${A.toFixed(3)} kN/m (${beta < 0 ? 'nur bis zum fallenden Gelände' : 'bis OK Gelände an der Wand'})`));
    }
    // ohne Sporn, Vorderseite 1.0 m Anzug auf 4 m: Vor der Mauer steht der Boden 0.8 m über dem Fundament, der Keil auf der
    // Vorderseite ist ½·0.8·0.2 m². Mit einem Sporn von 0.1 mm ist es praktisch dasselbe (vorher fehlte der Keil bei b_L = 0)
    {
      const wedge = { bL: 0, bW: 150, bWtop: 50, bR: 60, hFL: 50, hFM: 50, hFR: 50, hW: 400, crown: 0 };
      const make = (bL, betaP = 0) => run(wallCase({ H: 3.2, betaP, layers: SAND, passive: front, wall: { ...wedge, bL } }));
      const r = make(0);
      const p = r.earthLoads.passive;
      checks.push(check(r.ok && p && near(p.G, 18 * 0.5 * 0.8 * 0.2, 1e-6) && near(p.xs, 0.2 / 3, 1e-6), 'ohne Sporn: Erdkeil auf der geneigten Vorderseite G = 18·½·0.8·0.2 = 1.44 kN/m, x = 0.2/3 m'));
      checks.push(check(near(make(0.01).earthLoads.total.G, r.earthLoads.total.G, 0.01) && near(make(0.01).sliding.F, r.sliding.F, 1e-3), 'ohne Sporn: kein Sprung gegenüber b_L = 0.1 mm'));
      // Gelände fällt vor der Mauer: Der Keil wird kleiner; steiler als die Vorderseite gibt es keinen
      const y = 0.8 - 0.2 * tan(20); // Höhe des Geländes über dem Fundament bei x = 0
      checks.push(check(near(make(0, -20).earthLoads.passive?.G, 18 * 0.5 * y * 0.2, 1e-6), 'ohne Sporn, β_p = −20°: Keil ½·0.727·0.2 m²'));
      const vertical = run(wallCase({ H: 3.2, layers: SAND, passive: front, wall: { ...wedge, bWtop: 150 } }));
      checks.push(check(vertical.ok && !vertical.earthLoads.passive, 'ohne Sporn, lotrechte Vorderseite: kein Boden auf der Mauer'));
    }
    // steile Spornoberseite: Der Erdkörper hat an der Wand eine einspringende Ecke, vorher ging dort Fläche verloren
    {
      const r = run(wallCase({ H: 3.2, layers: SAND, passive: front, wall: { bL: 20, bW: 150, bWtop: 40, bR: 30, hFL: 20, hFM: 110, hFR: 110, hW: 330, crown: 0 } }));
      const A = 0.2 * (1.0 + 0.1) / 2 + 0.5 * 0.1 * (0.1 / 3); // Trapez über dem Sporn und Dreieck auf der Vorderseite
      checks.push(check(r.ok && near(r.earthLoads.passive?.G, 18 * A, 1e-6), `steile Spornoberseite: A = 0.110 + 0.0017 = ${A.toFixed(4)} m²`));
    }
    // fallendes Gelände, oberste Schicht dünner als Δh = 3·tan 10° = 0.529 m: Ihr Keil an der Wand zählt mit der eigenen Wichte
    {
      const layers = [{ h: 0.5, gamma: 22, phi: 30, K: 0.3 }, { h: 20, gamma: 17, phi: 30, K: 0.3 }];
      const r = run(wallCase({ H: 4, beta: -10, layers, wall: { ...RECT, bR: 300 } }));
      const A = 3 * 4 - 0.5 * 9 * tan(10);
      const A1 = (0.5 * 0.5 * 0.5) / tan(10);
      const faces = r.earthLoads.faces.filter((f) => f.side === 'active');
      checks.push(check(r.ok && near(r.earthLoads.active.G, 22 * A1 + 17 * (A - A1), 1e-6) && faces.length === 2 && faces[0].nr === 1 && near(faces[0].A, A1, 1e-9),
        `dünne oberste Schicht bei β = −10°: G = 22·${A1.toFixed(3)} + 17·${(A - A1).toFixed(3)} kN/m`));
      // Grundwasser 0.3 m unter OK Gelände an der Wand, noch im Keil: darunter zählt γ′ (ohne Wasserdruck auf die Sohle)
      const wet = run(wallCase({ H: 4, beta: -10, gws: 0.3, layers, wall: { ...RECT, bR: 300 } }));
      const width = (z) => Math.min(3, z / tan(10)); // Breite des Bodens in der Tiefe z
      const area = (z0, z1, n = 4000) => { let A0 = 0; for (let i = 0; i < n; i += 1) A0 += (width(z0 + ((i + 0.5) * (z1 - z0)) / n) * (z1 - z0)) / n; return A0; };
      const minus = wet.uplift ? 0 : 10;
      checks.push(check(near(wet.earthLoads.active.G, 22 * area(0, 0.3) + (22 - minus) * area(0.3, 0.5) + (17 - minus) * area(0.5, 4), 0.01), 'Grundwasser im fallenden Keil: trocken γ, darunter die Wichte unter Wasser'));
      // gleiche Wichte: Die Teilung ändert nichts; Grundwasser im Keil: Der Boden darüber bleibt trocken
      const same = run(wallCase({ H: 4, beta: -10, layers: layers.map((l) => ({ ...l, gamma: 19 })), wall: { ...RECT, bR: 300 } }));
      checks.push(check(near(same.earthLoads.active.G, 19 * A, 1e-6), 'gleiche Wichte in beiden Schichten: G = γ·A'));
    }
    // Wand stark zur Luftseite geneigt: Der Wandrücken liegt oben vor der Spornspitze (x_tR < 0). Auflast und Erde zählen beide
    // ab x_tR; auf dem kurzen Sporn liegt nur das Dreieck unter der überhängenden Vorderseite
    {
      const r = run(wallCase({ H: 4, q: 25, alpha: -12, layers: SAND, passive: front, wall: { bL: 10, bW: 60, bWtop: 60, bR: 200, hFL: 60, hFM: 60, hFR: 60, hW: 450, crown: 0 } }));
      const xt = 0.7 - 4.5 * tan(12);
      checks.push(check(r.ok && xt < 0 && near(r.surcharge.from, xt, 1e-6) && near(r.surcharge.G, 25 * (2.7 - xt), 1e-6) && near(r.surcharge.x, (2.7 + xt) / 2, 1e-6),
        `Wand über die Spornspitze geneigt: Auflast ab x_tR = ${xt.toFixed(3)} m, G_q = ${(25 * (2.7 - xt)).toFixed(2)} kN/m`));
      checks.push(check(near(r.earthLoads.active.G, (20 * 4.5 * (2 + (2.7 - xt))) / 2, 1e-6), 'Erde über der Ferse bis zum selben x_tR'));
      checks.push(check(r.earthLoads.passive && near(r.earthLoads.passive.G, (18 * 0.5 * 0.1 * 0.1) / tan(12), 1e-6), 'überhängende Vorderseite: Dreieck ½·0.1·0.1/tan 12° auf dem Sporn'));
    }
    // dasselbe mit schräger Spornoberseite (h_FL ≠ h_FM): Seite des Dreiecks über der Spornspitze, nicht über dem Wandfuss
    {
      const r = run(wallCase({ H: 3, alpha: -15, layers: SAND, passive: front, wall: { bL: 30, bW: 70, bWtop: 40, bR: 200, hFL: 20, hFM: 80, hFR: 80, hW: 500, crown: 0 } }));
      // Vorderseite: von (0.3, 0.8) nach (1.0 − 5·tan 15° − 0.4, 5.8); bei x = 0 in der Höhe y
      const run0 = 0.3 - (0.6 - 5 * tan(15));
      const y = 0.8 + (0.3 / run0) * 5;
      checks.push(check(r.earthLoads.passive && near(r.earthLoads.passive.G, 18 * 0.5 * 0.3 * (y - 0.2), 1e-6), `überhängende Vorderseite, schräger Sporn: Dreieck ½·0.3·${(y - 0.2).toFixed(3)}`));
    }
    // Vorderseite trifft das Gelände genau über der Spornspitze: kein Sprung gegenüber 0.1 mm mehr Einbindung
    {
      const make = (H) => run(wallCase({ H, alpha: -45, layers: SAND, passive: front, wall: { bL: 50, bW: 50, bWtop: 50, bR: 200, hFL: 50, hFM: 50, hFR: 50, hW: 100, crown: 0 } }));
      checks.push(check(near(make(0.5).earthLoads.passive?.G, 18 * 0.5 * 0.5 * 0.5, 1e-6) && near(make(0.4999).earthLoads.passive?.G, 18 * 0.5 * 0.5 * 0.5, 1e-6), 'Gelände endet genau über der Spornspitze: Dreieck ½·0.5·0.5 bleibt'));
    }
    // Gelände fällt bis unter das Fersenende: Der Erdkörper ist ein Dreieck bis zum Schnitt mit der Fersenoberseite
    for (const pressureOn of ['heel', 'back']) {
      const r = run(wallCase({ H: 1, beta: -25, layers: SAND, wall: { ...RECT, bR: 300, hW: 100, pressureOn } }));
      checks.push(check(r.earthLoads && near(r.earthLoads.active?.G, (20 * 0.5) / tan(25), 1e-6), `β = −25°, Gelände trifft die Fersenoberseite (${pressureOn}): G = 20·½·1·1/tan 25°`));
    }
    // schräge Fersenoberseite (h_FR < h_FM): Schnitt der Geländelinie mit der Oberseite von Hand
    {
      const r = run(wallCase({ H: 1, beta: -30, layers: SAND, wall: { ...RECT, bR: 300, hW: 100, hFM: 60, hFR: 30, pressureOn: 'back' } }));
      const width = 1 / (tan(30) - 0.1); // Gelände 1 − x·tan 30° trifft die Oberseite −0.1·x
      checks.push(check(near(r.earthLoads.active?.G, 20 * 0.5 * width, 1e-6), `β = −30°, Oberseite der Ferse fällt mit 10 %: G = 20·½·${width.toFixed(3)}`));
    }
    // Gelände am Fersenende unter der Sohle: Dort wirkt kein Erddruck mehr, die Erde an der Wand liegt trotzdem auf der Ferse
    for (const beta of [-26.5, -26.6, -30]) {
      const r = run(wallCase({ H: 1.2, beta, layers: SAND, wall: { ...RECT, bL: 80, bW: 50, bWtop: 50, bR: 300, hFL: 50, hFM: 50, hFR: 50, hW: 100 } }));
      checks.push(check(near(r.earthLoads.active?.G, (20 * 0.5) / tan(-beta), 1e-6), `β = ${beta}°: G = 20·½·1·1/tan ${-beta}°, kein Sprung`));
    }
    // steile Ferse hinter einer nach hinten geneigten Wand: einspringende Ecke auf der Erdseite
    {
      const r = run(wallCase({ H: 2.6, alpha: -10, layers: SAND, wall: { bL: 20, bW: 160, bWtop: 60, bR: 15, hFL: 60, hFM: 110, hFR: 10, hW: 280, crown: 0 } }));
      const A = 0.15 * 2.8 + 0.5 * 0.15 * 1.0 + 0.5 * 2.8 * 2.8 * tan(10); // Rechteck und Dreieck über der Ferse, Dreieck hinter der Wand
      checks.push(check(r.ok && near(r.earthLoads.active.G, 20 * A, 1e-6), `steile Ferse, α = −10°: A = ${A.toFixed(4)} m²`));
    }
    groups.push({ title: 'Stützmauer: Erdgewicht an ungewöhnlichen Formen (Rechenprüfung 26.12.2026)', checks });
  }

  // ---------- Rechenprüfung 26.12.2026: Kohäsion nur unter der Kippachse (geneigte Sohle, mit dem echten Erddruckmodul) ----------
  try {
    const { computeEarthPressure } = await import('./earth-pressure.js');
    const checks = [];
    // Sohle 10° geneigt, Achse an der Spornspitze (z = 4.5 m), Ferse 3.5·tan 10° = 0.617 m tiefer. Kohäsion erst ab z = 4.6 m,
    // also ganz unter der Achse: Sie nimmt dem dort zurückdrehenden Erddruck etwas weg, das kippende Moment wird grösser
    const drop = 3.5 * Math.tan((10 * Math.PI) / 180);
    const make = (h1, c, soleAngle = 10) => {
      const { model } = wallCase({ H: 4.5, layers: [{ h: h1, gamma: 20, phi: 30 }, { h: 20, gamma: 20, phi: 25, c }], wall: { ...RECT, soleAngle } });
      model.minPressure = false;
      const ep = computeEarthPressure(model, wallEarthPressureOptions(model));
      return { ep, r: collect(computeWall(model, ep)) };
    };
    const { ep, r } = make(4.6, 6);
    const r0 = make(4.6, 0).r;
    const [p1, p2] = ep.active.parts;
    const h = drop - 0.1;
    const Mc = -2 * 6 * Math.sqrt(p2.K) * h * (0.1 + h / 2); // Kraft 2c·√K·h, Hebel unter der Achse
    const t = r.tipping;
    checks.push(check(r.ok && r0.ok && near(t.cohesionRaw, Mc, 1e-6), `ΣM_c = −E_c·Hebel = ${Mc.toFixed(3)} kNm/m (negativ, nicht 0)`));
    checks.push(check(near(t.MdriveDesign, r0.tipping.MdriveDesign + 1.35 * -Mc, 1e-6) && t.S < r0.tipping.S, `M_dst,d um 1.35·${(-Mc).toFixed(3)} grösser als ohne Kohäsion`));
    // Gegenprobe: Netto-Druckfigur (K·σ_v − 2c·√K) direkt um die Achse gedreht
    const moment = (e, from, to, n = 2000) => { let M = 0; for (let i = 0; i < n; i += 1) { const z = from + ((i + 0.5) * (to - from)) / n; M += (e(z) * (4.5 - z) * (to - from)) / n; } return M; };
    const M = moment((z) => p1.K * 20 * z, 0, 4.6) + moment((z) => p2.K * 20 * z - 12 * Math.sqrt(p2.K), 4.6, 4.5 + drop);
    checks.push(check(near(t.driveNetRaw, M, 1e-3), `Gegenprobe mit der Netto-Druckfigur: M = ${M.toFixed(3)} kNm/m`));
    // Erddruck im Ganzen unter der Achse (niedrige Mauer, lange Sohle mit 20°): Er dreht zurück, auch nach Abzug der Kohäsion.
    // Dann kippt nichts, obwohl ΣM_c negativ ist
    {
      const { model } = wallCase({ H: 0.8, layers: [{ h: 1, gamma: 20, phi: 32 }, { h: 20, gamma: 20, phi: 30, c: 4 }], wall: { ...RECT, bL: 50, bW: 30, bWtop: 30, bR: 400, hFL: 30, hFM: 30, hFR: 30, hW: 70, soleAngle: 20 } });
      model.minPressure = false;
      const low = collect(computeWall(model, computeEarthPressure(model, wallEarthPressureOptions(model)))).tipping;
      checks.push(check(low.cohesionRaw < 0 && low.driveRaw < low.cohesionRaw && low.noDrive && low.MdriveDesign === 0, `Erddruck dreht zurück (ΣM_dst = ${low.driveRaw.toFixed(2)}, ΣM_c = ${low.cohesionRaw.toFixed(2)}): kein kippendes Moment`));
    }
    // Anteile einzeln: Mit negativem ΣM_c bleibt die Auflast ganz, der Boden behält sein Vorzeichen; ohne Kohäsion ist er nie kleiner als 0
    {
      const below = wallTippingValues({ stabRaw: 100, passiveRaw: 0, driveRaw: -2, cohesionRaw: -1, surchargeRaw: 0.3 });
      const none = wallTippingValues({ stabRaw: 100, passiveRaw: 0, driveRaw: 1, cohesionRaw: 0, surchargeRaw: 2 });
      checks.push(check(near(below.earthRaw, -2.3, 1e-9) && below.earthNetRaw === 0 && near(below.MdriveDesign, 0.45, 1e-9) && none.earthRaw === 0 && near(none.MdriveDesign, 3, 1e-9), 'Anteile: Auflast bleibt, Boden mit Vorzeichen nur bei negativem ΣM_c'));
    }
    // Kohäsion über der Achse: wie bisher ein positives ΣM_c, das vom kippenden Moment abgezogen wird
    const above = make(2, 6, 0).r.tipping;
    checks.push(check(above.cohesionRaw > 0 && near(above.driveNetRaw, above.driveRaw - above.cohesionRaw, 1e-9), 'Kohäsion über der Achse: ΣM_c positiv, wie bisher abgezogen'));
    groups.push({ title: 'Stützmauer: Kohäsion unter der Kippachse (Rechenprüfung 26.12.2026)', checks });
  } catch (error) {
    groups.push({ title: 'Stützmauer: Kohäsion unter der Kippachse (Rechenprüfung 26.12.2026)', checks: [check(false, `Erddruckmodul: ${error.message}`)] });
  }

  // ---------- Entscheide 28.12.2026: senkrechter Erddruck E_av (mit dem echten Erddruckmodul) ----------
  groups.push(verticalPressureGroup());
  groups.push(verticalPressureStrips());
  groups.push(verticalPressureJoints());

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
    checks.push(check(/Sporn aussen“ \(Kipp L\)/.test(de) && /„Wand links“/.test(de) && !/Wand L\)/.test(de) && /toe, outer edge”/.test(en) && !/tilt L/.test(en), 'Kippachsen-Namen wie in der Auswahl'));
    groups.push({ title: 'Stützmauer: Meldungen DE/EN', checks });
  }

  return groups;
}
