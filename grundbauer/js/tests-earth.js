// Tests für den Erddruck (earth-pressure.js) und seine Meldungen (messages-earth.js).
// Enthält keine Tabellenwerte aus Kursunterlagen: Beiwerte werden mit Formeln geprüft (Spezialfälle, Gleitkeil),
// Zahlen stammen aus den Rechenergebnissen von tools/reference_case_checks.js oder werden hier nachgerechnet.
import {
  computeEarthPressure, coulombKah, coulombKph, jakyK0, roundK,
  linearCentroid, positiveResultant, positiveCentroid, pressureKernel, decompose, ordinateAt, activeWithoutLoad, cohesionCoefPassive,
} from './earth-pressure.js';
import { defaultModel, emptyModel, clone } from './model.js';
import { MESSAGES } from './messages-earth.js';
import { message } from './messages.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const rad = (deg) => (deg * Math.PI) / 180;
const f = (value, digits = 4) => (Number.isFinite(value) ? value.toFixed(digits) : String(value));

const layer = (id, side, h, gamma, phi, c = 0) => ({ id, side, h, gamma, phi, c, ME: null });
function makeModel(changes, layers) {
  const model = emptyModel();
  Object.assign(model, { minPressure: false }, changes);
  model.layers = layers;
  return model;
}

// Alle Codes, die in diesen Tests vorkommen (für die Prüfung der Meldungen)
const seenCodes = new Set();
function run(model, options) {
  const ep = computeEarthPressure(model, options);
  for (const item of [...ep.errors, ...ep.warnings]) seenCodes.add(item.code);
  return ep;
}
const codes = (list) => list.map((item) => item.code);

// ---------- 1. Referenzfälle (tools/reference_case_checks.js) ----------

function referenceGroups() {
  const groups = [];

  {
    // Prüfung 2025 (:51-100) = Startbeispiel der Desktop-App. Die Desktop-App setzt β nur in der obersten Schicht an:
    // Haken „Geländeneigung auch in tieferen Schichten“ aus (betaAllLayers = false) prüft dieses Verhalten weiter.
    const checks = [];
    const m = defaultModel();
    m.minPressure = false;
    m.betaAllLayers = false;
    const ep = run(m);
    const [p1, p2] = ep.active.parts;
    const pa = ep.polygon.active;
    checks.push(check(ep.ok && ep.active.parts.length === 2 && ep.passive === null && ep.water === null && ep.ratio === null, 'Prüfung 2025: zwei Teilschichten, keine passive Seite, kein Wasser'));
    checks.push(check(near(p1.eTop, 4.03, 0.01) && near(p1.eBottom, 46.35, 0.01), `e_ah1 oben/unten 4.03 / 46.35 (${f(p1.eTop, 3)} / ${f(p1.eBottom, 3)})`));
    checks.push(check(near(p1.rect, 20.15, 0.01) && near(p1.tri, 105.79, 0.01), `E_ah1 Rechteck/Dreieck 20.15 / 105.79 (${f(p1.rect, 3)} / ${f(p1.tri, 3)})`));
    checks.push(check(near(p2.eTop, 28.87, 0.01) && near(p2.eBottom, 38.91, 0.01), `e_ah2 oben/unten 28.87 / 38.91 (${f(p2.eTop, 3)} / ${f(p2.eBottom, 3)})`));
    checks.push(check(near(p2.rect, 57.73, 0.01) && near(p2.tri, 10.04, 0.01) && near(p2.Ec, 20.04, 0.01), `E_ah2 Rechteck/Dreieck/E_c 57.73 / 10.04 / 20.04 (${f(p2.rect, 3)} / ${f(p2.tri, 3)} / ${f(p2.Ec, 3)})`));
    checks.push(check(p1.beta === 10 && p2.beta === 0 && p2.net && !p2.net.tension && p2.net.t0 === null && p2.governs === 'net', 'β nur Schicht 1; Schicht 2 netto ohne Zug, kein Druckbeginn'));
    checks.push(check(near(ep.active.E, 173.67, 0.01), `E_ah,korr ohne Mindesterddruck = 173.67 (${f(ep.active.E, 3)})`));
    // φ_m bleibt als Angabe; zerlegt wird je Teilschicht mit δ_i = 2/3·φ_i (Web, Entscheid: E_av = Σ E_ah,i·tan(δ_i − α);
    // die Desktop-App zerlegt Σ E_ah mit 2/3·φ_m – ihre Werte für δ, E_a und E_av gelten hier deshalb nicht mehr)
    const EvLayer = p1.E * Math.tan(rad((2 / 3) * 25)) + p2.E * Math.tan(rad((2 / 3) * 32.5));
    checks.push(check(near(ep.active.phiMean, 27.14, 0.01) && pa.layered && pa.items.length === 2 && near(pa.items[1].delta, (2 / 3) * 32.5, 1e-12),
      `φ_mittel 27.14 als Angabe, δ je Schicht (${f(ep.active.phiMean, 3)}, ${pa.items.map((x) => f(x.delta, 3)).join(' / ')})`));
    checks.push(check(near(pa.Ev, EvLayer, 1e-9) && near(pa.E, Math.hypot(ep.active.E, EvLayer), 1e-9) && near(pa.theta, (Math.atan2(EvLayer, ep.active.E) * 180) / Math.PI, 1e-9) && !pa.withWater,
      `E_av = Σ E_ah,i·tan(δ_i) = ${f(EvLayer, 3)}, E_a = √(E_ah² + E_av²) = ${f(pa.E, 3)}`));
    // Mit Mindesterddruck: in Schicht 2 gilt oben K(φ = 40°), unten der Erddruck mit Kohäsion (Hüllkurve, Entscheid 26.12.2026;
    // die Desktop-App nimmt je Teilschicht die grössere Kraft: 174.27)
    const m2 = defaultModel();
    m2.minPressure = true;
    m2.betaAllLayers = false;
    const ep2 = run(m2);
    const [, q2, q3] = ep2.active.parts;
    const kmin = roundK(coulombKah({ alpha: 0, beta: 0, phi: 40, deltaRatio: 2 / 3 }));
    const sv2 = 10 + 21 * 5;
    const svEqual = q2.sigmaC / (q2.K - kmin);
    const zEqual = 5 + (svEqual - sv2) / 20;
    checks.push(check(ep2.active.parts.length === 3 && q2.Kmin === kmin && q2.governs === 'min' && q3.governs === 'net' && q2.cutBelow === 'min' && q2.piece === 1 && q3.piece === 2 && near(q2.bottom, zEqual, 1e-9)
      && near(q2.E, 0.5 * (sv2 + svEqual) * (zEqual - 5) * kmin, 1e-9), `Mit Mindesterddruck: Schicht 2 bis z = ${f(zEqual, 3)} m mit K(40°), darunter netto (${ep2.active.parts.map((p) => f(p.E, 3)).join(' + ')})`));
    checks.push(check(near(ep2.active.E, 174.719, 0.001) && ep2.active.parts[0].Kmin === null, `E_ah mit Mindesterddruck = 174.719 (${f(ep2.active.E, 3)})`));
    groups.push({ title: 'Erddruck: Referenzfall Prüfung 2025', checks });
  }

  {
    // Tiefenfenster (:107), Passivstapel ab Sohle (:210-300)
    const checks = [];
    const short = run(makeModel({ H: 7, T: 14.17, continueLast: false }, [layer(0, 'active', 5, 20, 30), layer(1, 'active', 3, 20, 30)]));
    checks.push(check(!short.ok && codes(short.errors).includes('epActiveProfileShort') && short.active === null, 'Fortsetzung aus: 5 + 3 m reichen nicht bis H + T = 21.17 m → Fehler, Schicht 2 wird nicht erfunden'));
    const cont = run(makeModel({ H: 7, T: 14.17 }, [layer(0, 'active', 5, 20, 30), layer(1, 'active', 3, 20, 30)]));
    const last = cont.active.parts.at(-1);
    checks.push(check(cont.ok && near(last.bottom, 21.17, 1e-9) && near(last.h, 16.17, 1e-9) && last.continued && !cont.active.parts[0].continued, 'Fortsetzung an: Schicht 2 bis H + T = 21.17 m (fortgesetzt markiert)'));
    const deep = run(makeModel({ mode: 'sheetPile', H: 7, T: 3, continueLast: false }, [layer(0, 'active', 5, 20, 30), layer(1, 'active', 5, 20, 32.5)]));
    checks.push(check(deep.ok && near(deep.active.parts[0].h, 5) && near(deep.active.parts[1].h, 5) && near(deep.active.parts[1].bottom, 10), 'Aktive Schicht 2 endet nicht an der Sohle (h = 5 bis H + T)'));
    const pp = deep.passive.parts;
    checks.push(check(pp.length === 1 && pp[0].nr === 2 && near(pp[0].top, 7) && near(pp[0].h, 3) && deep.passive.source === 'active', 'Passiv (Aktivprofil): Schicht 1 über der Sohle fällt weg, Schicht 2 von 7 bis 10 m'));
    const phys = run(makeModel({ mode: 'sheetPile', H: 7, T: 2 }, [layer(0, 'active', 5, 20, 30), layer(1, 'active', 4, 20, 30)]));
    checks.push(check(phys.passive.parts.length === 1 && near(phys.passive.parts[0].top, 7) && near(phys.passive.parts[0].h, 2) && phys.passive.parts[0].sv === 0, 'Aktivprofil als Passivprofil behält die physische Tiefe (2 m im Fenster 7 … 9 m), Vorlast ab Sohle'));
    const left = run(makeModel({ H: 7, T: 4, gws: 8 }, [layer(0, 'active', 5, 21, 30), layer(1, 'passive', 4, 20, 30)]));
    const lp = left.passive.parts;
    checks.push(check(left.ok && lp.length === 2 && near(lp[0].top, 7) && near(lp[0].h, 1) && !lp[0].wet && lp[0].gammaEff === 20, 'Eigene passive Schicht beginnt an der Sohle (7 m), trocken bis GWS 8 m'));
    checks.push(check(near(lp[1].top, 8) && near(lp[1].h, 3) && lp[1].wet && lp[1].gammaEff === 10 && lp[0].piece === 1 && lp[1].piece === 2 && near(lp[1].sv, 20), 'Nasser Teil ab GWS mit γ\' = 10, Vorlast 20 kN/m² aus dem trockenen Teil'));
    // Passive φ_mittel und Kräfte hängen nicht von Schichten über der Sohle ab
    const stack = (phi1, phi2) => makeModel({ mode: 'sheetPile', H: 4.7, T: 3.25 }, [
      layer(0, 'active', 2.3, 20, phi1), layer(1, 'active', 2.4, 19, phi2), layer(2, 'active', 2, 18, 20, 12), layer(3, 'active', 1.25, 21, 35),
    ]);
    const a = run(stack(40, 32.5));
    const b = run(stack(10, 45));
    const phiRef = (20 * 2 + 35 * 1.25) / 3.25;
    checks.push(check(a.ok && b.ok && near(a.passive.phiMean, phiRef, 1e-12) && near(b.passive.phiMean, phiRef, 1e-12), `Passiv φ_mittel nur aus dem Fenster unter der Sohle (${f(a.passive.phiMean)} = ${f(phiRef)})`));
    checks.push(check(near(a.passive.E, b.passive.E, 1e-9) && near(a.polygon.passive.E, b.polygon.passive.E, 1e-9) && near(a.polygon.passive.Ev, b.polygon.passive.Ev, 1e-9), 'Passiv E_ph, E_p, E_pV unabhängig von den Schichten über der Sohle'));
    checks.push(check(near(a.passive.E, a.passive.Egross + a.passive.Ec, 1e-9) && a.passive.Ec > 0, 'Passive Kohäsion wird addiert (E_ph = Σ Brutto + Σ E_c)'));
    groups.push({ title: 'Erddruck: Tiefenfenster und Passivstapel', checks });
  }

  {
    // Überlagerung (:177): einseitige Ordinaten an Schichtgrenzen
    const checks = [];
    const sigmaC = 63.951544 / 7.15;
    const side = { parts: [
      { top: 0, bottom: 5, h: 5, pTop: 3.39, pBottom: 38.985 },
      { top: 5, bottom: 12.15, h: 7.15, pTop: 23 - sigmaC, pBottom: 51.6 - sigmaC },
    ] };
    checks.push(check(near(ordinateAt(side, 5, false), 38.985, 1e-6) && near(ordinateAt(side, 5, true), 14.055728, 1e-6), 'Überlagerung: an der Schichtgrenze oben 38.985, unten 14.0557 (Netto der unteren Schicht)'));
    const atBase = ordinateAt(side, 7);
    checks.push(check(near(atBase, 22.055728, 1e-6) && near(((ordinateAt(side, 5) + atBase) / 2) * 2, 36.111456, 1e-6), 'Überlagerung: 5 … 7 m mit der unteren Schicht an beiden Enden (22.0557, Kraft 36.1115)'));
    const active = { parts: [{ top: 6, bottom: 8, h: 2, pTop: 20, pBottom: 30 }, { top: 8, bottom: 10, h: 2, pTop: 5, pBottom: 15 }] };
    const passive = { parts: [{ top: 7, bottom: 9, h: 2, pTop: 0, pBottom: 40 }] };
    checks.push(check(near(ordinateAt(active, 8, false) - ordinateAt(passive, 8), 10) && near(ordinateAt(active, 8, true) - ordinateAt(passive, 8), -15) && near(ordinateAt(active, 9) - ordinateAt(passive, 9), -30), 'Überlagerung aktiv − passiv: Sprung bei 8 m bleibt erhalten (10 / −15), bei 9 m −30'));
    checks.push(check(ordinateAt(active, 3) === 0 && ordinateAt(null, 3) === 0, 'Ausserhalb der Teilschichten 0'));
    // Mit einem echten Modell: Ordinaten der Skizze = Netto-Werte der Rechnung
    const ep = run(makeModel({ H: 7, q: 10, delta: '2/3' }, [layer(0, 'active', 5, 21, 25), layer(1, 'active', 2, 20, 30, 15)]));
    const [u, l] = ep.active.parts;
    checks.push(check(near(ordinateAt(ep.active, 5, false), u.eBottom) && near(ordinateAt(ep.active, 5, true), l.eTop - l.sigmaC) && l.pTop === l.net.top, 'Skizze nutzt dieselben Netto-Ordinaten wie die Rechnung'));
    groups.push({ title: 'Erddruck: Überlagerung', checks });
  }

  {
    // Netto-Wasser (:307), Kohäsions-Zugabschnitt (:473), Mindestdruck (:493), Kap. 6 (:553), γ' (:675), Zerlegung (:1031)
    const checks = [];
    const w = run(makeModel({ H: 7, T: 2, gws: 5 }, [layer(0, 'active', 9, 20, 30)])).water;
    checks.push(check(w && w.parts.length === 2 && near(w.parts[0].E, 20) && near(w.parts[1].E, 40) && near(w.E, 60) && near(w.E, 0.5 * 10 * 4 ** 2 - 0.5 * 10 * 2 ** 2), 'Netto-Wasser: Dreieck 20 + Rechteck 40 = 60 kN/m = aktives − passives Dreieck'));
    checks.push(check(w && w.parts.length === 2 && near(w.hw, 2) && near(w.parts[1].eTop, 20) && near(w.z, (20 * (5 + 4 / 3) + 40 * 8) / 60), 'Netto-Wasser: h_w = H − GWS, Rechteck 20 kN/m², Angriffstiefe'));

    checks.push(check(near(positiveResultant(-10, 10, 4), 10) && near(positiveCentroid(-10, 10, 4), 10 / 3), 'Kohäsion: nur die untere positive Fläche (10 kN/m) zählt, Angriff 10/3 m'));
    checks.push(check(Math.max(0, 0.5 * (0 + 20) * 4 - 40) === 0 && near(positiveResultant(10, -10, 4), 10) && near(positiveCentroid(10, -10, 4), 2 / 3), 'Kohäsion: globale Korrektur wäre 0, positiver Teil oben ebenfalls richtig'));
    const coh = run(makeModel({ H: 4, q: 0, delta: '0' }, [layer(0, 'active', 4, 20, 30, 10)]));
    const cp = coh.active.parts[0];
    const sc = 2 * 10 * Math.sqrt(cp.K);
    const t0 = sc / (20 * cp.K);
    checks.push(check(cp.net.tension && near(cp.net.t0, t0, 1e-12) && near(cp.E, 0.5 * (cp.eBottom - sc) * (4 - t0), 1e-9) && near(cp.zRel, t0 + (2 / 3) * (4 - t0), 1e-9), `Modell mit Zugabschnitt: t0 = ${f(t0, 3)} m, Kraft und Angriff der positiven Fläche`));
    checks.push(check(cp.E > cp.Egross - cp.Ec && cp.governs === 'net', 'Netto-Kraft ohne Zug ist grösser als E − E_c'));

    const minTop = (0 / 0.5) * 0.25;
    const minBottom = (20 / 0.5) * 0.25;
    checks.push(check(near(positiveResultant(minTop, minBottom, 4), 20) && Math.max(positiveResultant(-10, 10, 4), positiveResultant(minTop, minBottom, 4)) === 20, 'Mindesterddruck (K 0.5 → 0.25): 20 kN/m massgebend gegenüber 10 kN/m'));
    const mp = run(makeModel({ H: 4, q: 0, delta: '0', minPressure: true }, [layer(0, 'active', 4, 20, 30, 10)])).active.parts[0];
    checks.push(check(mp.Kmin === roundK(coulombKah({ phi: 40 })) && mp.governs === 'min' && near(mp.E, 0.5 * 80 * mp.Kmin * 4, 1e-9) && near(mp.pBottom, 80 * mp.Kmin, 1e-9), 'Modell: Mindesterddruck mit K(φ = 40°) massgebend, Ordinaten σ_v · K_min'));

    const ka = pressureKernel(0.3, 20, 7, 0, 5);
    const kp = pressureKernel(3.0, 20, 7, 0, 5);
    checks.push(check(near(ka.Egross - ka.Ec, 108.6595, 1e-4) && near(kp.Egross + kp.Ec, 1591.2436, 1e-4), 'Kap. 6: aktiv Kohäsion abziehen 108.6595, passiv addieren 1591.2436'));
    const rest = run(makeModel({ mode: 'atRest', H: 7, q: 0 }, [layer(0, 'active', 7, 20, 30, 5)]));
    checks.push(check(jakyK0(30) === 0.5 && near(rest.atRest.E, 245, 1e-9) && rest.atRest.Ec === 0 && rest.atRest.parts[0].sigmaC === 0, 'Kap. 6: Ruhedruck 245 kN/m mit K0 = 0.5, Kohäsion ohne Einfluss'));

    const g10 = run(makeModel({ H: 3, q: 10, gws: 0 }, [layer(0, 'active', 3, 10, 30)])).active.parts[0];
    checks.push(check(g10.wet && g10.gammaEff === 0 && near(g10.eBottom, g10.eTop), 'γ = γ_w unter Wasser: γ\' = 0, Druck bleibt konstant'));
    const g20 = run(makeModel({ mode: 'sheetPile', H: 3, T: 2, gws: 1 }, [layer(0, 'active', 5, 20, 30)]));
    const wetActive = g20.active.parts.find((part) => part.piece === 2);
    checks.push(check(g20.active.parts[0].gammaEff === 20 && wetActive.gammaEff === 10 && g20.passive.parts[0].gammaEff === 10, 'γ\' nur einmal abgezogen (aktiv nass 10, Kopie im Passivprofil ebenfalls 10), trocken unverändert'));

    const bad = decompose(100, 90);
    const good = decompose(100, 30);
    checks.push(check(!bad.ok && good.ok && near(good.E, 115.4701, 1e-4) && near(good.Ev, 57.735, 1e-3), 'Zerlegung: θ = 90° ungültig statt 0; θ = 30° → E = 115.4701'));
    checks.push(check(near(linearCentroid(0, 10, 3), 2) && near(linearCentroid(5, 5, 3), 1.5) && near(linearCentroid(0, 0, 3), 1.5), 'Angriffstiefe Dreieck 2/3 h, Rechteck h/2, leere Fläche h/2'));
    groups.push({ title: 'Erddruck: Wasser, Kohäsion, Mindesterddruck, Kap. 6, γ\', Zerlegung', checks });
  }
  return groups;
}

// ---------- 2. Beiwerte nach Coulomb ----------

// Unabhängige Kontrolle: ebener Gleitkeil (Coulomb), Wand vom Fuss (0, 0) bis Kopf (tan ψ, 1), Boden rechts der Wand,
// Gelände ab dem Kopf mit β. ψ > 0: Kopf zur Erdseite hin (überhängend) – das entspricht α > 0 der Eingabe.
// Aktiv: Maximum, passiv: Minimum der horizontalen Wandkraft über die Neigung ϑ der Gleitfläche.
function wedgeK(psi, beta, phi, delta, passive) {
  const s = passive ? -1 : 1;
  const ps = rad(psi);
  const ph = rad(phi);
  const de = rad(delta);
  const A = [Math.tan(ps), 1];
  const cb = Math.cos(rad(beta));
  const sb = Math.sin(rad(beta));
  const wall = [Math.sin(ps), Math.cos(ps)];
  const nWall = [Math.cos(ps), -Math.sin(ps)];
  const dP = [nWall[0] * Math.cos(de) + s * wall[0] * Math.sin(de), nWall[1] * Math.cos(de) + s * wall[1] * Math.sin(de)];
  const force = (thetaDeg) => {
    const u = [Math.cos(rad(thetaDeg)), Math.sin(rad(thetaDeg))];
    const det = u[0] * -sb + u[1] * cb;
    if (Math.abs(det) < 1e-12) return NaN;
    const r = (A[0] * -sb + A[1] * cb) / det;
    const t = (u[0] * A[1] - u[1] * A[0]) / det;
    if (r <= 0 || t < 0) return NaN;
    const C = [r * u[0], r * u[1]];
    const W = 0.5 * Math.abs(A[0] * C[1] - A[1] * C[0]);
    const n = [-u[1], u[0]];
    const dR = [n[0] * Math.cos(ph) + s * u[0] * Math.sin(ph), n[1] * Math.cos(ph) + s * u[1] * Math.sin(ph)];
    const D = dR[0] * dP[1] - dR[1] * dP[0];
    const P = (dR[0] * W) / D;
    const R = (-W * dP[0]) / D;
    if (!(P > 0) || !(R > 0)) return NaN;
    return P * dP[0];
  };
  const better = (a, b) => (passive ? a < b : a > b);
  let best = NaN;
  let at = 0;
  for (let th = 0.25; th < 180; th += 0.25) {
    const value = force(th);
    if (Number.isFinite(value) && (!Number.isFinite(best) || better(value, best))) {
      best = value;
      at = th;
    }
  }
  let lo = at - 0.25;
  let hi = at + 0.25;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 80; i++) {
    const x1 = hi - g * (hi - lo);
    const x2 = lo + g * (hi - lo);
    const f1 = force(x1);
    const f2 = force(x2);
    if (!Number.isFinite(f1) || (Number.isFinite(f2) && better(f2, f1))) lo = x1; else hi = x2;
  }
  const final = force((lo + hi) / 2);
  return 2 * (Number.isFinite(final) && (!Number.isFinite(best) || !better(best, final)) ? final : best);
}

function coulombGroups() {
  const checks = [];
  let special = 0;
  let product = 0;
  let count = 0;
  for (let phi = 10; phi <= 50; phi += 2.5) {
    count++;
    const ka = coulombKah({ alpha: 0, beta: 0, phi, deltaRatio: 0 });
    const kp = coulombKph({ alpha: 0, beta: 0, phi, deltaRatio: 0 });
    if (near(ka, Math.tan(rad(45 - phi / 2)) ** 2, 1e-12) && near(kp, Math.tan(rad(45 + phi / 2)) ** 2, 1e-9)) special++;
    if (near(ka * kp, 1, 1e-12)) product++;
  }
  checks.push(check(special === count, `α = β = δ = 0: K_ah = tan²(45° − φ/2), K_ph = tan²(45° + φ/2) für φ 10 … 50° (${special}/${count})`));
  checks.push(check(product === count, 'α = β = δ = 0: K_ah · K_ph = 1'));

  const activeCases = [[0, 0, 30, 0], [10, 0, 30, 2 / 3], [-10, 0, 30, 2 / 3], [0, 10, 30, 2 / 3], [20, -10, 35, 1 / 3], [-20, 20, 25, 2 / 3], [15, 5, 22.5, 1 / 3], [-5, -20, 40, 2 / 3], [0, 25, 25, 0]];
  let okA = 0;
  const badA = [];
  for (const [alpha, beta, phi, ratio] of activeCases) {
    const k = coulombKah({ alpha, beta, phi, deltaRatio: ratio });
    const wk = wedgeK(alpha, beta, phi, ratio * phi, false);
    if (near(k, wk, 2e-5 * wk)) okA++; else badA.push(`α ${alpha} β ${beta} φ ${phi}: ${f(k, 6)} ≠ ${f(wk, 6)}`);
  }
  checks.push(check(okA === activeCases.length, `K_ah = Gleitkeil nach Coulomb (Maximum), α > 0 = Wandkopf zur Erdseite (${okA}/${activeCases.length}) ${badA.join('; ')}`));
  const passiveCases = [[0, 0, 30], [-10, 0, 30], [-20, -20, 30], [0, -10, 30], [-20, 10, 25], [-10, -20, 40], [0, 0, 20], [10, 5, 32.5]];
  let okP = 0;
  const badP = [];
  for (const [alpha, beta, phi] of passiveCases) {
    const k = coulombKph({ alpha, beta, phi, deltaRatio: 1 / 3 });
    const wk = wedgeK(alpha, beta, phi, phi / 3, true);
    if (near(k, wk, 2e-5 * wk)) okP++; else badP.push(`α ${alpha} β ${beta} φ ${phi}: ${f(k, 6)} ≠ ${f(wk, 6)}`);
  }
  checks.push(check(okP === passiveCases.length, `K_ph mit |δ_p| = φ/3 = Gleitkeil (Minimum) (${okP}/${passiveCases.length}) ${badP.join('; ')}`));

  const ka = (alpha, beta, ratio = 2 / 3) => coulombKah({ alpha, beta, phi: 30, deltaRatio: ratio });
  const kp = (alpha, beta) => coulombKph({ alpha, beta, phi: 30, deltaRatio: 1 / 3 });
  checks.push(check(ka(0, 10) > ka(0, 0) && ka(0, 0) > ka(0, -10), 'Aktiv: ansteigendes Gelände (β > 0) vergrössert K_ah, fallendes verkleinert'));
  checks.push(check(ka(10, 0) < ka(0, 0) && ka(0, 0) < ka(-10, 0), 'Aktiv: α > 0 (Wandkopf zur Erdseite) verkleinert K_ah, α < 0 vergrössert'));
  checks.push(check(ka(0, 0, 2 / 3) < ka(0, 0, 1 / 3) && ka(0, 0, 1 / 3) < ka(0, 0, 0), 'Aktiv: Wandreibung verkleinert K_ah'));
  checks.push(check(kp(0, -10) < kp(0, 0) && kp(0, 0) < kp(0, 10), 'Passiv: fallender Böschungsfuss (β_p < 0) verkleinert K_ph'));
  checks.push(check(kp(-20, 0) < kp(-10, 0) && kp(-10, 0) < kp(0, 0), 'Passiv: Einbindneigung α_p < 0 verkleinert K_ph'));
  checks.push(check(coulombKph({ phi: 30, deltaRatio: 1 / 3 }) === coulombKph({ phi: 30, deltaRatio: -1 / 3 }) && coulombKph({ phi: 30 }) > coulombKph({ phi: 30, deltaRatio: 0 }), 'Passiv: δ_p geht als Betrag ein (Standard |δ_p| = φ/3), Wandreibung vergrössert K_ph'));
  checks.push(check(Number.isNaN(coulombKah({ beta: 30, phi: 25 })) && Number.isFinite(coulombKah({ beta: 25, phi: 25 })) && Number.isNaN(coulombKph({ beta: -30, phi: 25 })), 'NaN bei β > φ (aktiv) bzw. β < −φ (passiv), β = φ noch definiert'));
  checks.push(check(Number.isNaN(coulombKph({ phi: 60, deltaRatio: 2 / 3, beta: 20 })) && Number.isNaN(coulombKah({ phi: Number.NaN })) && Number.isNaN(coulombKah({ phi: -5 })), 'NaN bei Wurzelterm ≥ 1 (passiv) und ungültigem φ'));
  checks.push(check(coulombKah({ phi: 30, deltaRatio: '2/3' }) === coulombKah({ phi: 30, deltaRatio: 2 / 3 }) && coulombKah({ phi: 30, deltaRatio: '1/3' }) === coulombKah({ phi: 30, deltaRatio: 1 / 3 }), 'δ/φ als Schlüssel oder Zahl'));
  checks.push(check(roundK(0.12349) === 0.123 && roundK(0.98751) === 0.988 && Number.isNaN(roundK(Number.NaN)) && jakyK0(30) === 0.5 && jakyK0(0) === 1, 'roundK auf 3 Stellen, jakyK0'));
  const ep = run(makeModel({ H: 5, beta: 30 }, [layer(0, 'active', 5, 20, 25)]));
  checks.push(check(!ep.ok && codes(ep.errors).includes('epKUndefined') && ep.errors[0].params.layer === 1 && ep.active.parts.length === 0, 'Modell mit β > φ: Fehler epKUndefined statt stiller 0'));
  const epP = run(makeModel({ H: 5, T: 2, betaP: -30 }, [layer(0, 'active', 7, 20, 30), layer(1, 'passive', 2, 20, 25)]));
  checks.push(check(!epP.ok && epP.errors.some((e) => e.code === 'epKUndefined' && e.params.side === 'passive'), 'Passiv mit β_p < −φ: Fehler epKUndefined (passiv)'));
  return [{ title: 'Erddruck: Beiwerte nach Coulomb', checks }];
}

// ---------- 3. Unabhängige Nachrechnung mit Zufallsfällen ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Coulomb in der Schreibweise mit ψ = α der Eingabe (Kopf zur Erdseite positiv), unabhängig vom Modul geschrieben
function refKah(psi, beta, phi, ratio) {
  const p = rad(phi), w = rad(psi), b = rad(beta), d = rad(ratio * phi);
  const root = Math.sqrt((Math.sin(p + d) * Math.sin(p - b)) / (Math.cos(w - d) * Math.cos(w + b)));
  return Math.cos(p + w) ** 2 / (Math.cos(w) ** 2 * (1 + root) ** 2);
}
function refKph(psi, beta, phi) {
  const p = rad(phi), w = rad(psi), b = rad(beta), d = rad(phi / 3);
  const root = Math.sqrt((Math.sin(p + d) * Math.sin(p + b)) / (Math.cos(w + d) * Math.cos(b + w)));
  return Math.cos(p - w) ** 2 / (Math.cos(w) ** 2 * (1 - root) ** 2);
}

// Referenz: Profil, Spannungen und Ordinaten direkt aus dem Modell, Kräfte durch numerische Integration über z
function reference(model, T) {
  const atRest = model.mode === 'atRest';
  const Teff = atRest ? 0 : T;
  const H = model.H;
  const botA = atRest ? H : H + Teff;
  const botP = H + Teff;
  const gws = model.gws;
  const ratio = model.delta === '2/3' ? 2 / 3 : model.delta === '1/3' ? 1 / 3 : 0;
  const build = (list, start, end) => {
    let top = start;
    const prof = list.map((item, i) => {
      const entry = { top, bottom: top + item.h, layer: item, nr: i + 1 };
      top += item.h;
      return entry;
    });
    if (model.continueLast && prof.length && end > prof.at(-1).top) prof.at(-1).bottom = end;
    return prof;
  };
  const aProf = build(model.layers.filter((l) => l.side === 'active'), 0, botA);
  const own = model.layers.filter((l) => l.side === 'passive');
  let pProf = [];
  if (own.length) pProf = build(own, H, botP);
  else if (model.mode === 'sheetPile' || model.passiveFromActive) pProf = aProf;

  // ∫ γ_eff über [from, to] durch die Profilschichten (unter GWS γ − 10)
  const weight = (prof, from, to) => {
    let sum = 0;
    for (const e of prof) {
      const a = Math.max(e.top, from);
      const b = Math.min(e.bottom, to);
      if (b <= a) continue;
      const wet = gws === null ? 0 : Math.max(0, b - Math.max(a, gws));
      sum += e.layer.gamma * (b - a) - 10 * wet;
    }
    return sum;
  };
  const N = 600;
  const integrate = (fn, a, b) => {
    let E = 0;
    let M = 0;
    const dz = (b - a) / N;
    for (let i = 0; i < N; i++) {
      const z = a + (i + 0.5) * dz;
      const e = fn(z);
      E += e * dz;
      M += e * z * dz;
    }
    return { E, M };
  };
  const side = (kind, prof, from, to, load) => {
    const marks = new Set([from, to]);
    for (const e of prof) for (const z of [e.top, e.bottom]) if (z > from && z < to) marks.add(z);
    if (gws !== null && gws > from && gws < to) marks.add(gws);
    const list = [...marks].sort((x, y) => x - y);
    const out = { E: 0, M: 0, Egross: 0, Ec: 0, phiH: 0, h: 0 };
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (b - a < 1e-9) continue;
      const mid = (a + b) / 2;
      const e = prof.find((item) => mid > item.top && mid < item.bottom);
      if (!e) continue;
      const L = e.layer;
      const sv = (z) => load + weight(prof, from, z);
      let K;
      let Kmin = null;
      if (kind === 'atRest') K = roundK(1 - Math.sin(rad(L.phi)));
      else if (kind === 'active') {
        const beta = e.nr === 1 || model.betaAllLayers !== false ? model.beta : 0;
        K = roundK(refKah(model.alpha, beta, L.phi, ratio));
        if (L.c > 0 && model.minPressure) Kmin = roundK(refKah(model.alpha, beta, 40, ratio));
      } else K = roundK(refKph(model.alphaP, model.betaP, L.phi));
      const c = kind === 'atRest' ? 0 : L.c;
      const sc = c > 0 ? 2 * c * Math.sqrt(K) : 0;
      const gross = integrate((z) => K * sv(z), a, b);
      let used = gross;
      if (kind === 'active' && c > 0) {
        used = integrate((z) => Math.max(0, K * sv(z) - sc, Kmin === null ? 0 : Kmin * sv(z)), a, b);
      } else if (kind === 'passive' && c > 0) {
        used = integrate((z) => K * sv(z) + sc, a, b);
      }
      out.E += used.E;
      out.M += used.M;
      out.Egross += gross.E;
      out.Ec += sc * (b - a);
      out.phiH += L.phi * (b - a);
      out.h += b - a;
    }
    out.z = out.E > 1e-12 ? out.M / out.E : null;
    out.phiMean = out.h > 0 ? out.phiH / out.h : 0;
    return out;
  };
  const ref = { botA, botP };
  ref.main = side(atRest ? 'atRest' : 'active', aProf, 0, botA, model.q);
  ref.passive = !atRest && Teff > 0 ? side('passive', pProf, H, botP, model.pSole) : null;
  ref.water = null;
  if (gws !== null && gws < botA - 1e-9) {
    const hw = Math.max(0, H - gws);
    const pw = (z) => (z <= H ? 10 * Math.max(0, z - gws) : 10 * hw);
    let E = 0;
    let M = 0;
    for (const [a, b] of [[gws, H], [H, botA]]) {
      if (b - a < 1e-9) continue;
      const r = integrate(pw, a, b);
      E += r.E;
      M += r.M;
    }
    ref.water = { E, z: E > 1e-12 ? M / E : null };
  }
  return ref;
}

function randomModel(rnd, index) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const between = (lo, hi, step) => Math.round((lo + rnd() * (hi - lo)) / step) * step;
  const modeRoll = rnd();
  const mode = modeRoll < 0.55 ? 'earth' : modeRoll < 0.7 ? 'sheetPile' : modeRoll < 0.85 ? 'wall' : 'atRest';
  const H = between(2, 10, 0.1);
  const T = rnd() < 0.5 ? 0 : between(0.5, 5, 0.05);
  const m = emptyModel();
  Object.assign(m, {
    mode, H, T: mode === 'wall' ? between(0, 3, 0.5) : T,
    q: rnd() < 0.3 ? 0 : between(0, 30, 0.5),
    pSole: rnd() < 0.5 ? 0 : between(0, 20, 0.5),
    alpha: rnd() < 0.4 ? 0 : between(-20, 20, 0.5),
    delta: pick(['0', '1/3', '2/3']),
    alphaP: rnd() < 0.4 ? 0 : between(-20, 0, 0.5),
    betaP: rnd() < 0.4 ? 0 : between(-20, 10, 0.5),
    continueLast: rnd() < 0.8,
    passiveFromActive: rnd() < 0.3,
    minPressure: rnd() < 0.5,
  });
  const layers = [];
  const nA = 1 + Math.floor(rnd() * 4);
  for (let i = 0; i < nA; i++) {
    const gamma = rnd() < 0.1 ? between(10, 12, 0.5) : between(16, 23, 0.5);
    layers.push(layer(i, 'active', between(0.5, 5, 0.1), gamma, between(20, 40, 0.1), rnd() < 0.5 ? 0 : between(1, 25, 0.5)));
  }
  const nP = Math.floor(rnd() * 4);
  for (let i = 0; i < nP; i++) layers.push(layer(nA + i, 'passive', between(0.3, 3, 0.1), between(16, 22, 0.5), between(20, 40, 0.1), rnd() < 0.6 ? 0 : between(1, 20, 0.5)));
  m.layers = layers;
  m.beta = rnd() < 0.4 ? 0 : Math.min(between(-20, 20, 0.5), layers[0].phi);
  // β auch in tieferen Schichten (Standard) oder nur oben; mit allen Schichten höchstens das kleinste aktive φ
  m.betaAllLayers = rnd() < 0.6;
  if (m.betaAllLayers) m.beta = Math.min(m.beta, ...layers.filter((l) => l.side === 'active').map((l) => l.phi));
  const Tcalc = mode === 'wall' ? T : m.T;
  const botA = mode === 'atRest' ? H : H + Tcalc;
  if (!m.continueLast) {
    // Profile so wählen, dass sie die Berechnungstiefe abdecken (sonst wäre es der Fehlerfall)
    const act = layers.filter((l) => l.side === 'active');
    const sum = act.reduce((s, l) => s + l.h, 0);
    if (sum < botA) act.at(-1).h += Math.round((botA - sum + 0.5) * 10) / 10;
    const pas = layers.filter((l) => l.side === 'passive');
    const psum = pas.reduce((s, l) => s + l.h, 0);
    if (pas.length && psum < Tcalc) pas.at(-1).h += Math.round((Tcalc - psum + 0.5) * 10) / 10;
  }
  // GWS: keins, zufällig, auf einer Schichtgrenze, 0 oder an der Sohle
  const gRoll = rnd();
  if (gRoll < 0.35) m.gws = null;
  else if (gRoll < 0.75) m.gws = between(0, botA + 2, 0.05);
  else {
    const bounds = [0, H];
    let z = 0;
    for (const l of layers.filter((item) => item.side === 'active')) bounds.push((z += l.h));
    m.gws = pick(bounds);
  }
  return { model: m, options: mode === 'wall' ? { T } : undefined, T: Tcalc, index };
}

function randomGroups() {
  const rnd = mulberry32(20251205);
  const total = 300;
  const failures = [];
  let passed = 0;
  let withPassive = 0;
  let withWater = 0;
  let withMin = 0;
  let withTension = 0;
  for (let i = 0; i < total; i++) {
    const { model, options, T } = randomModel(rnd, i);
    const before = JSON.stringify(model);
    const ep = run(model, options);
    const ref = reference(model, T);
    const bad = [];
    const tolE = (E) => 1e-3 + 1e-6 * Math.abs(E);
    if (!ep.ok) bad.push(`Fehler ${codes(ep.errors).join(',')}`);
    if (JSON.stringify(model) !== before) bad.push('Modell verändert');
    const main = ep.mode === 'atRest' ? ep.atRest : ep.active;
    const sides = [[main, ref.main, 0, ref.botA, 'aktiv']];
    if (ref.passive) sides.push([ep.passive, ref.passive, model.H, ref.botP, 'passiv']);
    else if (ep.passive) bad.push('passive Seite ohne Einbindung');
    for (const [s, r, top, bottom, name] of sides) {
      if (!s) { bad.push(`${name} fehlt`); continue; }
      if (!near(s.E, r.E, tolE(r.E))) bad.push(`${name} E ${f(s.E)} ≠ ${f(r.E)}`);
      if (!near(s.Egross, r.Egross, tolE(r.Egross))) bad.push(`${name} E brutto ${f(s.Egross)} ≠ ${f(r.Egross)}`);
      if (!near(s.Ec, r.Ec, 1e-9 + 1e-9 * r.Ec)) bad.push(`${name} E_c ${f(s.Ec)} ≠ ${f(r.Ec)}`);
      if (r.z === null ? s.z !== null : !near(s.z, r.z, 1e-3)) bad.push(`${name} z ${f(s.z)} ≠ ${f(r.z)}`);
      if (!near(s.phiMean, r.phiMean, 1e-9)) bad.push(`${name} φ_m ${f(s.phiMean)} ≠ ${f(r.phiMean)}`);
      // Summen und Zusammenhang der Teilschichten
      const sum = (key) => s.parts.reduce((acc, p) => acc + p[key], 0);
      const moment = s.parts.reduce((acc, p) => acc + p.E * p.z, 0);
      if (!near(sum('E'), s.E, 1e-9 * (1 + s.E)) || !near(sum('Egross'), s.Egross, 1e-9 * (1 + s.Egross)) || !near(sum('Ec'), s.Ec, 1e-9 * (1 + s.Ec))) bad.push(`${name} Σ Teilschichten`);
      if (s.E > 1e-9 && !near(moment / s.E, s.z, 1e-9 * (1 + s.z))) bad.push(`${name} Σ Momente`);
      if (s.parts.length) {
        if (!near(s.parts[0].top, top, 1e-9) || !near(s.parts.at(-1).bottom, bottom, 1e-9)) bad.push(`${name} Fenster ${f(s.parts[0].top)} … ${f(s.parts.at(-1).bottom)}`);
        for (let k = 0; k < s.parts.length; k++) {
          const p = s.parts[k];
          if (!near(p.eBottom - p.eTop, p.K * p.gammaEff * p.h, 1e-9) || !near(p.rect, p.eTop * p.h, 1e-9) || !near(p.tri, 0.5 * (p.eBottom - p.eTop) * p.h, 1e-9) || !near(p.Egross, p.rect + p.tri, 1e-9) || !near(p.eTop, p.K * p.sv, 1e-9)) bad.push(`${name} Kern Teil ${k + 1}`);
          if (!near(p.z, p.top + p.zRel, 1e-12) || p.zRel < -1e-12 || p.zRel > p.h + 1e-9) bad.push(`${name} Angriff Teil ${k + 1}`);
          if (k > 0) {
            const prev = s.parts[k - 1];
            if (!near(prev.bottom, p.top, 1e-9)) bad.push(`${name} Lücke bei ${f(p.top)}`);
            if (!near(prev.sv + prev.gammaEff * prev.h, p.sv, 1e-9)) bad.push(`${name} σ_v Sprung bei ${f(p.top)}`);
          }
          if (p.governs === 'min') withMin++;
          if (p.net && p.net.tension) withTension++;
        }
      }
    }
    if (ref.passive) withPassive++;
    // Wasser
    if (ref.water) {
      withWater++;
      if (!ep.water || !near(ep.water.E, ref.water.E, tolE(ref.water.E)) || (ref.water.z === null ? ep.water.z !== null : !near(ep.water.z, ref.water.z, 1e-3))) bad.push(`Wasser ${ep.water ? f(ep.water.E) : 'null'} ≠ ${f(ref.water.E)}`);
    } else if (ep.water) bad.push('Wasser ohne GWS im Bereich');
    // Kräfteparallelogramme und E_ph / E_ah
    const waterE = ep.water ? ep.water.E : 0;
    // Zerlegung je Teilschicht: E_v = Σ E_h,i · tan(r·φ_i − α), φ_i = 40° beim Mindesterddruck; dazu W·tan(−α) des Wassers auf die
    // geneigte Wand; E = √(E_h² + E_v²) mit Wasser (Entscheide 26.12.2026)
    const polyCheck = (poly, s, r, alpha, wE, name) => {
      if (!s || !(s.Egross > 0 || s.E > 0 || wE > 0)) {
        if (poly) bad.push(`${name}: Parallelogramm ohne Kraft`);
        return;
      }
      if (!poly) { bad.push(`${name}: Parallelogramm fehlt`); return; }
      const loaded = s.parts.filter((p) => p.E > 1e-9);
      const phiOf = (p) => (p.governs === 'min' ? 40 : p.phi);
      const soilV = loaded.reduce((sum, p) => sum + p.E * Math.tan(rad(r * phiOf(p) - alpha)), 0);
      const Ev = soilV + wE * Math.tan(rad(-alpha));
      const E = Math.hypot(s.E + wE, Ev);
      const thetas = loaded.map((p) => r * phiOf(p) - alpha);
      const same = thetas.every((t) => Math.abs(t - thetas[0]) <= 1e-9);
      const theta = !thetas.length ? r * s.phiMean - alpha : same ? thetas[0] : (Math.atan2(soilV, s.E) * 180) / Math.PI;
      if (!near(poly.Eh, s.E + wE, 1e-9 * (1 + poly.Eh)) || !near(poly.theta, theta, 1e-9) || !near(poly.Ev, Ev, 1e-9 * (1 + Math.abs(Ev))) || !near(poly.E, E, 1e-9 * (1 + E))
        || poly.layered !== !same) bad.push(`${name}: Parallelogramm`);
    };
    const ratio = model.delta === '2/3' ? 2 / 3 : model.delta === '1/3' ? 1 / 3 : 0;
    if (ep.mode === 'atRest') polyCheck(ep.polygon.atRest, ep.atRest, 0, 0, waterE, 'Ruhedruck');
    else {
      polyCheck(ep.polygon.active, ep.active, ratio, model.alpha, waterE, 'aktiv');
      if (ep.passive) polyCheck(ep.polygon.passive, ep.passive, -1 / 3, model.alphaP, 0, 'passiv');
      const pa = ep.polygon.active;
      const pp = ep.polygon.passive;
      if (pa && pp && pa.Eh > 0 && pp.Eh > 0) {
        if (!ep.ratio || !near(ep.ratio.value, pp.Eh / pa.Eh, 1e-12) || ep.ratio.ok !== (pp.Eh / pa.Eh >= 1.35)) bad.push('E_ph/E_ah');
      } else if (ep.ratio) bad.push('E_ph/E_ah ohne Kräfte');
    }
    if (bad.length) failures.push(`Fall ${i + 1} (${model.mode}, H ${model.H}, T ${T}, GWS ${model.gws}, ${model.layers.length} Schichten): ${bad.slice(0, 4).join('; ')}`);
    else passed++;
  }
  const checks = [check(passed === total, `${passed}/${total} Zufallsfälle (Startwert fest) stimmen mit der numerischen Integration überein`)];
  for (const text of failures.slice(0, 8)) checks.push(check(false, text));
  checks.push(check(withPassive > 60 && withWater > 80 && withMin > 10 && withTension > 10, `Abdeckung: ${withPassive} mit passiver Seite, ${withWater} mit Wasser, ${withMin} Teile mit Mindesterddruck, ${withTension} Teile mit Zugabschnitt`));
  return [{ title: 'Erddruck: unabhängige Nachrechnung (300 Zufallsfälle)', checks }];
}

// ---------- 4. Entscheide vom 26.12.2026: Hüllkurve, Zerlegung, Hinweise zu α_p ----------

// Mindesterddruck je Tiefe: Das Ergebnis hängt nicht davon ab, wie derselbe Boden in Schichten geteilt ist
function envelopeGroup() {
  const checks = [];
  const soil = (id, h, more = {}) => ({ ...layer(id, 'active', h, 20, 25, 10), ...more });
  const base = (layers, changes = {}) => run(makeModel({ H: 6, q: 0, delta: '2/3', minPressure: true, ...changes }, layers));
  const one = base([soil(0, 6)]);
  const [p1, p2] = one.active.parts;
  // Handrechnung: e_c = 2·10·√0.346 = 11.764, σ_v,gleich = 11.764/(0.346 − 0.179) = 70.445 kN/m², z = 3.522 m
  checks.push(check(one.active.parts.length === 2 && near(p1.bottom, 3.522, 0.001) && near(p1.E, 22.21, 0.01) && near(p2.E, 52.49, 0.01) && near(one.active.E, 74.69, 0.01) && near(one.active.z, 4.161, 0.001),
    `H 6, γ 20, φ 25, c 10: Kreuzung z = ${f(p1.bottom, 3)} m, E_ah = ${f(p1.E, 2)} + ${f(p2.E, 2)} = ${f(one.active.E, 2)} kN/m`));
  checks.push(check(p1.governs === 'min' && p2.governs === 'net' && p1.cutBelow === 'min' && p2.cutBelow === null && p1.piece === 1 && p2.piece === 2 && !p1.aboveGws && near(p1.pBottom, p2.pTop, 1e-9),
    'Über der Kreuzung der Mindesterddruck, darunter der Erddruck mit Kohäsion; der Druck hat dort keinen Sprung'));
  const same = (a, b) => near(a.active.E, b.active.E, 1e-9) && near(a.active.z, b.active.z, 1e-9) && near(a.polygon.active.Ev, b.polygon.active.Ev, 1e-9);
  for (const [name, hs] of [['zwei Hälften', [3, 3]], ['drei Teile', [1, 3.3, 1.7]], ['zwölf Teile', Array(12).fill(0.5)], ['Grenze an der Kreuzung', [p1.bottom, 6 - p1.bottom]], ['Grenze 0.1 mm darüber', [p1.bottom - 1e-4, 6 - p1.bottom + 1e-4]]]) {
    const cut = base(hs.map((h, i) => soil(i, h)));
    const tol = name.startsWith('Grenze 0.1') ? 1e-4 : 1e-9;
    checks.push(check(near(cut.active.E, one.active.E, tol) && near(cut.active.z, one.active.z, tol) && cut.active.parts.every((p) => p.h > 1e-5), `Derselbe Boden in Teilen (${name}): E_ah = ${f(cut.active.E, 3)}, gleich wie als eine Schicht`));
  }
  // Zufallsfälle: beliebig geteilt, mit Auflast, Grundwasser, Neigungen
  const rnd = mulberry32(26122026);
  const between = (lo, hi) => lo + rnd() * (hi - lo);
  let bad = 0;
  let crossed = 0;
  for (let i = 0; i < 200; i++) {
    const H = Math.round(between(3, 10) * 10) / 10;
    const more = { gamma: Math.round(between(17, 22)), phi: Math.round(between(15, 38)), c: Math.round(between(1, 25)) };
    const changes = { H, T: rnd() < 0.5 ? 0 : 2, q: Math.round(between(0, 25)), gws: rnd() < 0.5 ? null : Math.round(between(0, H) * 10) / 10, alpha: Math.round(between(-12, 12)), beta: Math.round(between(-10, 10)), delta: ['0', '1/3', '2/3'][Math.floor(rnd() * 3)] };
    const whole = base([soil(0, H + 3, more)], changes);
    const [a, b] = [between(0.1, 0.5), between(0.55, 0.95)].map((x) => x * (H + 3));
    const split = base([soil(0, a, more), soil(1, b - a, more), soil(2, H + 3 - b, more)], changes);
    if (whole.active.parts.some((p) => p.cutBelow === 'min')) crossed++;
    if (!same(whole, split)) bad++;
  }
  checks.push(check(!bad && crossed > 50, `200 Zufallsfälle, dieselbe Schicht in drei Teilen: E_ah, z_ah und E_av gleich (${crossed} mit Kreuzung, ${bad} abweichend)`));
  // Teilung am GWS und an der Kreuzung in derselben Schicht: 1.1, 1.2, 1.3 von oben
  for (const [gws, at] of [[2, [2, null]], [5, [null, 5]]]) {
    const wet = base([soil(0, 6)], { gws });
    checks.push(check(wet.active.parts.length === 3 && wet.active.parts.map((p) => p.piece).join() === '1,2,3' && wet.active.parts.filter((p) => p.cutBelow === 'gws').length === 1 && wet.active.parts.filter((p) => p.cutBelow === 'min').length === 1
      && wet.active.parts.every((p, i) => at[i] === undefined || at[i] === null || near(p.bottom, at[i], 1e-12)) && wet.active.parts.every((p) => p.aboveGws === p.bottom <= gws + 1e-9),
    `GWS ${gws} m und Kreuzung ${f(wet.active.parts.find((p) => p.cutBelow === 'min').bottom, 3)} m in einer Schicht: drei Teile, richtig gezählt`));
  }
  // Ohne Kohäsion, ohne Mindesterddruck und bei φ ≥ 40° keine Teilung
  for (const [name, ep] of [['c = 0', base([soil(0, 6, { c: 0 })])], ['Mindesterddruck aus', base([soil(0, 6)], { minPressure: false })], ['φ = 42°', base([soil(0, 6, { phi: 42 })])]]) {
    checks.push(check(ep.active.parts.length === 1 && ep.active.parts[0].piece === 0 && ep.active.parts[0].cutBelow === null, `${name}: keine Teilung (E_ah = ${f(ep.active.E, 2)})`));
  }
  // Aktive Seite ohne Auflast (Stützmauer, Sohldruck ohne q) = Rechnung mit q = 0, die Kreuzung liegt tiefer
  const loaded = base([soil(0, 6)], { q: 15, gws: 4 });
  const free = base([soil(0, 6)], { q: 0, gws: 4 });
  const without = activeWithoutLoad(loaded.active, 15);
  checks.push(check(near(without.E, free.active.E, 1e-9) && near(without.z, free.active.z, 1e-9) && without.parts.length === free.active.parts.length && without.parts.every((p, i) => near(p.bottom, free.active.parts[i].bottom, 1e-9) && p.piece === free.active.parts[i].piece)
    && without.parts[0].bottom > loaded.active.parts[0].bottom + 0.5, `Ohne Auflast neu geteilt: E = ${f(without.E, 3)} wie mit q = 0 gerechnet (${f(free.active.E, 3)})`));
  return { title: 'Erddruck: Mindesterddruck in jeder Tiefe (Hüllkurve)', checks };
}

// Senkrechter Anteil des Wasserdrucks an der geneigten Wand; Mindesterddruck mit seinem eigenen δ_min
function decompositionGroup() {
  const checks = [];
  const tan = (deg) => Math.tan(rad(deg));
  const wall = (alpha, changes = {}, c = 0) => run(makeModel({ H: 5, q: 10, gws: 2, delta: '2/3', alpha, ...changes }, [layer(0, 'active', 9, 20, 30, c)]));
  for (const alpha of [-10, 8]) {
    const ep = wall(alpha);
    const p = ep.polygon.active;
    const soilV = ep.active.parts.reduce((sum, x) => sum + x.E * tan(20 - alpha), 0);
    checks.push(check(near(p.EvWater, 45 * tan(-alpha), 1e-9) && near(p.Evw, soilV, 1e-9) && near(p.Ev, soilV + p.EvWater, 1e-9) && near(p.E, Math.hypot(ep.active.E + 45, p.Ev), 1e-9) && near(p.theta, 20 - alpha, 1e-9),
      `α = ${alpha}°, W = 45 kN/m: W_v = W·tan(−α) = ${f(p.EvWater, 3)}, E_av,ges = ${f(p.Evw, 3)} + W_v = ${f(p.Ev, 3)}`));
  }
  const up = wall(0).polygon.active;
  checks.push(check(Object.is(up.EvWater, 0) && near(up.Ev, up.Evw, 1e-12), 'Senkrechte Wand: W_v = 0, der Wasserdruck wirkt waagrecht'));
  const dry = wall(-10, { gws: null }).polygon.active;
  checks.push(check(Object.is(dry.EvWater, 0) && near(dry.Ev, dry.Evw, 1e-12), 'Geneigte Wand ohne Wasser: kein W_v'));
  // Einbindung: Unter der Sohle zählt nur der Überdruck von hinten, W = 45 + 30·2 = 105 kN/m
  const deep = wall(-10, { T: 2 }).polygon.active;
  checks.push(check(near(deep.EvWater, 105 * tan(10), 1e-9), `Mit Einbindung: W_v aus dem ganzen W = 105 kN/m (${f(deep.EvWater, 3)})`));
  // Mindesterddruck: E_av = E_ah · tan(δ_min − α), δ_min = 2/3 · 40°
  const least = run(makeModel({ H: 5, q: 0, delta: '2/3', minPressure: true }, [layer(0, 'active', 5, 20, 26, 22)]));
  const lp = least.polygon.active;
  checks.push(check(least.active.parts.length === 1 && least.active.parts[0].governs === 'min' && near(lp.Ev, least.active.E * tan(80 / 3), 1e-9) && near(lp.theta, 80 / 3, 1e-9) && !lp.layered && lp.items[0].min,
    `Nur Mindesterddruck: Neigung δ_min = 26.67° (E_av = ${f(lp.Ev, 3)}), nicht 2/3 · 26°`));
  const mixed = run(makeModel({ H: 6, q: 0, delta: '2/3', minPressure: true, alpha: -5 }, [layer(0, 'active', 6, 20, 25, 10)]));
  const [a, b] = mixed.active.parts;
  checks.push(check(mixed.polygon.active.layered && near(mixed.polygon.active.Ev, a.E * tan(80 / 3 + 5) + b.E * tan(50 / 3 + 5), 1e-9), `Oben Mindesterddruck, unten Kohäsion: jeder Teil mit seinem δ (E_av = ${f(mixed.polygon.active.Ev, 3)})`));
  // Der Nachweis E_ph/E_ah bleibt, wie er war: nur waagrechte Kräfte
  const r = [0, -10].map((alphaWall) => run(makeModel({ H: 4, T: 3, q: 5, gws: 2, delta: '2/3', alpha: alphaWall, passiveFromActive: true }, [layer(0, 'active', 9, 20, 32)])));
  checks.push(check(r.every((ep) => near(ep.ratio.value, ep.passive.E / (ep.active.E + ep.water.E), 1e-12)), 'E_ph/E_ah,ges rechnet weiter nur mit den waagrechten Kräften'));
  return { title: 'Erddruck: Zerlegung mit Wasser an der geneigten Wand und mit δ_min', checks };
}

// Hinweise zur Wandneigung vor der Baugrube: ab α_p = +10° zu grosses K_ph, ab −10° mit Kohäsion zu grosser Kohäsionsanteil
function passiveTiltGroup() {
  const checks = [];
  const at = (alphaP, c = 0, changes = {}) => run(makeModel({ H: 5, T: 2, alphaP, ...changes }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 3, 20, 30, c)]));
  const find = (ep, code) => ep.warnings.find((w) => w.code === code);
  const texts = (item) => { const before = lang(); const out = ['de', 'en'].map((l) => { setLanguage(l, { store: false }); return message(item); }); setLanguage(before, { store: false }); return out; };
  const steps = [[-20, 0], [-10, 0], [0, 0], [9.99, 0], [10, 1], [10.01, 1], [20, 1]];
  checks.push(check(steps.every(([a, n]) => !!find(at(a), 'epPassiveTilt') === !!n), `Hinweis K_ph ab α_p = 10° (${steps.map(([a]) => `${a}°: ${find(at(a), 'epPassiveTilt') ? 'ja' : 'nein'}`).join(', ')})`));
  const [de, en] = texts(find(at(10), 'epPassiveTilt') || { code: 'epPassiveTilt', params: {} });
  const [K, K0] = [10, 0].map((a) => at(a).passive.parts[0].K);
  const shown = (v) => String(Math.round(v * 1000) / 1000);
  checks.push(check(de.includes(`K_ph = ${shown(K)} (bei senkrechter Wand ${shown(K0)})`) && /unsichere Seite/.test(de) && /α_p = 10°/.test(de) && en.includes(`K_ph = ${shown(K)} (vertical wall: ${shown(K0)})`), `Hinweis nennt K_ph und den Wert der senkrechten Wand (${de})`));
  const low = [[-9.99, 5, 0], [-10, 5, 1], [-10.01, 5, 1], [-20, 5, 1], [-10, 0, 0], [-20, 0, 0], [0, 5, 0], [10, 5, 0]];
  checks.push(check(low.every(([a, c, n]) => !!find(at(a, c), 'epPassiveTiltCohesion') === !!n), `Hinweis zur Kohäsion ab α_p = −10°, nur mit c > 0 (${low.map(([a, c]) => `${a}°/c ${c}: ${find(at(a, c), 'epPassiveTiltCohesion') ? 'ja' : 'nein'}`).join(', ')})`));
  const [deC, enC] = texts(find(at(-20, 5), 'epPassiveTiltCohesion') || { code: 'epPassiveTiltCohesion', params: {} });
  checks.push(check(/α_p = −20°/.test(deC) && /2·c·√K_ph zu gross \(unsichere Seite\)/.test(deC) && /too large \(unsafe side\)/.test(enC), `Text des Hinweises zur Kohäsion (${deC})`));
  // Steigt das Gelände vor der Wand an, ist 2·√K_ph nicht mehr zu gross (Gleitkeil φ 30°, α_p −10°, β_p 10°): kein Hinweis
  checks.push(check(!find(at(-10, 5, { betaP: 10 }), 'epPassiveTiltCohesion') && !!find(at(-20, 5, { betaP: -10 }), 'epPassiveTiltCohesion'), 'α_p = −10° mit steigendem Gelände: kein falscher Hinweis; fallendes Gelände: Hinweis'));
  checks.push(check(near(cohesionCoefPassive({ alpha: 0, beta: 0, phi: 30, delta: 0 }), 2 * Math.sqrt(3), 1e-9), 'Kohäsionsbeiwert ohne Neigung und Reibung = 2·√K_ph = 2·tan(45° + φ/2)'));
  checks.push(check(!at(0).warnings.some((w) => /^epPassiveTilt/.test(w.code)) && !run(makeModel({ mode: 'atRest', H: 5, alphaP: 20 }, [layer(0, 'active', 5, 20, 30)])).warnings.some((w) => /^epPassiveTilt/.test(w.code)), 'Senkrechte Wand und Ruhedruck: keine Hinweise zu α_p'));
  return { title: 'Erddruck: Hinweise zur Wandneigung vor der Baugrube (α_p)', checks };
}

// ---------- 5. Randfälle ----------

function edgeGroups() {
  const groups = [];
  groups.push(envelopeGroup());
  groups.push(decompositionGroup());
  groups.push(passiveTiltGroup());
  {
    const checks = [];
    const two = (gws, extra = {}) => makeModel({ H: 5, q: 10, gws, ...extra }, [layer(0, 'active', 3, 20, 30), layer(1, 'active', 4, 19, 32)]);
    const g0 = run(two(0));
    checks.push(check(g0.ok && g0.active.parts.length === 2 && g0.active.parts.every((p) => p.wet && p.piece === 0) && g0.active.parts[0].gammaEff === 10 && near(g0.active.parts[1].sv, 40), 'GWS = 0: alles nass, keine Teilung, σ_v mit γ\''));
    checks.push(check(near(g0.water.E, 125) && near(g0.water.z, 10 / 3) && g0.polygon.active.withWater && near(g0.polygon.active.Ehw, g0.active.E), 'GWS = 0: Wasserdreieck 125 kN/m, nur Bodenanteil wird zerlegt'));
    const gb = run(two(3));
    checks.push(check(gb.active.parts.length === 2 && !gb.active.parts[0].wet && gb.active.parts[1].wet && gb.active.parts.every((p) => p.piece === 0), 'GWS genau auf der Schichtgrenze: keine Teilung'));
    const gf = run(two(3.0000000001));
    checks.push(check(gf.active.parts.length === 2 && gf.active.parts.every((p) => p.piece === 0), 'GWS auf der Grenze bis auf Rundungsrauschen: keine Splitter-Teilschicht'));
    const gd = run(two(20));
    checks.push(check(gd.ok && gd.water === null && gd.active.parts.every((p) => !p.wet), 'GWS unter der Berechnungsunterkante: kein Wasser, alles trocken'));
    const gm = run(two(6, { T: 2 }));
    checks.push(check(gm.water && gm.water.E === 0 && gm.water.parts.length === 0 && gm.active.parts.some((p) => p.piece === 1) && gm.active.parts.some((p) => p.piece === 2 && near(p.top, 6)), 'GWS zwischen Sohle und Wandfuss: Teilung bei 6 m, Netto-Wasser 0'));
    // GWS unter der Wand, aber noch in Schicht 2 (3 … 7 m): Im Rechenfenster teilt er nichts, die Zahlen bleiben wie ohne GWS
    for (const [name, gws, extra] of [['GWS 6 m, Sohle 5 m', 6, {}], ['GWS genau an der Sohle', 5, {}], ['GWS 6.5 m, Wandfuss 6 m', 6.5, { T: 1 }], ['GWS 6 m, Ruhedruck', 6, { mode: 'atRest' }], ['GWS 6 m, Fortsetzen aus', 6, { continueLast: false }]]) {
      const three = (level) => { const model = two(level, extra); model.layers.push(layer(2, 'active', 3, 21, 28)); return run(model); }; // darunter noch eine Schicht: sonst kürzt das Profil Schicht 2 schon selbst
      const gu = three(gws);
      const dry = three(null);
      const side = gu.active || gu.atRest;
      const same = side && side.parts.length === 2 && near(side.E, (dry.active || dry.atRest).E, 1e-12);
      checks.push(check(gu.ok && same && side.parts.every((p) => p.piece === 0 && !p.wet), `${name}: keine Teilung der Schicht 2, E = ${f(side ? side.E : NaN)} kN/m wie ohne GWS`));
    }
    const go = run(makeModel({ H: 4, T: 2, q: 10, gws: 6.5 }, [layer(0, 'active', 6, 20, 30), layer(1, 'passive', 3, 19, 31), layer(2, 'passive', 2, 20, 33)]));
    checks.push(check(go.ok && go.passive.parts.length === 1 && go.passive.parts[0].piece === 0 && go.passive.pieces.every((p) => p.piece === 0), 'GWS unter dem Wandfuss in der eigenen passiven Schicht: keine Teilung'));
    // Stützmauer mit geneigter Sohle: vorn endet die Figur höher als hinten; ein GWS dazwischen teilt vorn nichts
    const slanted = (level) => computeEarthPressure(makeModel({ mode: 'wall', H: 4.5, q: 8, gws: level, delta: '2/3', passiveFromActive: true }, [layer(0, 'active', 4, 19, 31), layer(1, 'active', 5, 20, 29)]), { T: 1.1, activeBottom: 6.05, passiveBottom: 5.6 });
    const [ws, wd] = [slanted(5.8), slanted(null)];
    checks.push(check(ws.ok && ws.passive.parts.every((p) => p.piece === 0 && !p.wet) && ws.active.parts.some((p) => p.piece === 2 && p.wet) && near(ws.passive.E, wd.passive.E, 1e-12), 'Stützmauer mit geneigter Sohle, GWS zwischen den Unterkanten 5.60 und 6.05 m: Teilung nur hinten'));
    const gs = run(two(5, { T: 2 }));
    checks.push(check(gs.water && gs.water.E === 0 && gs.water.hw === 0, 'GWS an der Sohle: Netto-Wasser 0'));
    const wet = run(makeModel({ H: 7, q: 10, beta: 10, gws: 3, delta: '2/3', betaAllLayers: false }, [layer(0, 'active', 5, 21, 25), layer(1, 'active', 2, 20, 32.5)]));
    const [w1, w2, w3] = wet.active.parts;
    checks.push(check(w1.piece === 1 && w2.piece === 2 && w1.nr === 1 && w2.nr === 1 && w2.beta === 10 && w2.K === w1.K && w3.beta === 0, 'Haken aus: β gilt für die ganze oberste Schicht, auch für ihren Teil unter dem GWS, darunter β = 0'));
    const wetAll = run(makeModel({ H: 7, q: 10, beta: 10, gws: 3, delta: '2/3' }, [layer(0, 'active', 5, 21, 25), layer(1, 'active', 2, 20, 32.5)]));
    const a3 = wetAll.active.parts[2];
    checks.push(check(wetAll.ok && wetAll.active.parts.every((p) => p.beta === 10) && a3.K === roundK(coulombKah({ alpha: 0, beta: 10, phi: 32.5, deltaRatio: 2 / 3 })) && a3.K > w3.K,
      `Standard (Haken an): β = 10° auch in Schicht 2, K_ah2 = ${f(a3.K, 3)} > ${f(w3.K, 3)}`));
    const steep = run(makeModel({ H: 6, beta: 28, delta: '2/3' }, [layer(0, 'active', 3, 19, 32), layer(1, 'active', 3, 20, 26)]));
    const steepTop = run(makeModel({ H: 6, beta: 28, delta: '2/3', betaAllLayers: false }, [layer(0, 'active', 3, 19, 32), layer(1, 'active', 3, 20, 26)]));
    checks.push(check(!steep.ok && steep.errors.some((e) => e.code === 'epKUndefined' && e.params.layer === 2 && e.params.beta === 28) && steepTop.ok,
      'β > φ einer tieferen Schicht: Fehler nur mit „β auch in tieferen Schichten“'));
    groups.push({ title: 'Erddruck: Grundwasser', checks });
  }
  {
    const checks = [];
    const base = (extra, layers) => run(makeModel({ H: 5, q: 10, ...extra }, layers ?? [layer(0, 'active', 3, 20, 30), layer(1, 'active', 3, 19, 32), layer(2, 'passive', 1, 20, 30)]));
    const t0 = base({ T: 0 });
    checks.push(check(t0.ok && t0.passive === null && t0.bottomActive === 5 && t0.ratio === null && t0.polygon.passive === null && near(t0.active.parts.at(-1).bottom, 5), 'T = 0: keine passive Seite, aktiv bis H'));
    const on = base({ T: 2 });
    const lastA = on.active.parts.at(-1);
    const lastP = on.passive.parts.at(-1);
    checks.push(check(near(lastA.bottom, 7) && lastA.continued && near(lastP.bottom, 7) && lastP.continued && near(lastP.h, 2), 'Fortsetzung an: unterste Schicht beider Seiten bis H + T'));
    const off = base({ T: 2, continueLast: false }, [layer(0, 'active', 3, 20, 30), layer(1, 'active', 6, 19, 32), layer(2, 'passive', 2.5, 20, 30)]);
    checks.push(check(off.ok && near(off.active.parts.at(-1).h, 4) && !off.active.parts.at(-1).continued && near(off.passive.parts[0].h, 2), 'Fortsetzung aus, Profil lang genug: Schichten wie eingegeben, am Fenster abgeschnitten'));
    const offShort = base({ T: 2, continueLast: false }, [layer(0, 'active', 3, 20, 30), layer(1, 'active', 6, 19, 32), layer(2, 'passive', 1, 20, 30)]);
    checks.push(check(!offShort.ok && codes(offShort.errors).includes('epPassiveProfileShort') && offShort.errors[0].params.value === 6, 'Fortsetzung aus, passive Schichten zu kurz: Fehler'));
    const empty = base({ T: 2 }, [layer(0, 'active', 7, 20, 30)]);
    checks.push(check(empty.ok && empty.passive.parts.length === 0 && empty.passive.E === 0 && empty.polygon.passive === null && empty.ratio === null && codes(empty.warnings).includes('epNoPassiveLayers'), 'Leere passive Seite: E_ph = 0, Hinweis, kein Verhältnis'));
    const fromActive = base({ T: 2, passiveFromActive: true }, [layer(0, 'active', 7, 20, 30)]);
    checks.push(check(fromActive.passive.parts.length === 1 && fromActive.passive.source === 'active' && near(fromActive.passive.parts[0].top, 5) && fromActive.ratio !== null, 'passiveFromActive: Aktivprofil unter der Sohle als Passivprofil'));
    // Erddruck: Die Meldung sagt, was zu tun ist; die Stützmauer hat kein Feld T (Entscheid des Nutzers vom 25.12.2026)
    const bothLangs = (item) => { const before = lang(); const out = ['de', 'en'].map((l) => { setLanguage(l, { store: false }); return message(item); }); setLanguage(before, { store: false }); return out; };
    const noLayers = (ep) => bothLangs(ep.warnings.find((w) => w.code === 'epNoPassiveLayers'));
    const [todoDe, todoEn] = noLayers(empty);
    checks.push(check(/Schicht vor der Wand eingeben/.test(todoDe) && /Passivprofil aus Aktivprofil/.test(todoDe) && /Einbindetiefe T auf 0 setzen/.test(todoDe) && /enter a layer in front of the wall/.test(todoEn) && /embedment depth T to 0/.test(todoEn),
      `Leere passive Seite: Die Meldung sagt, was zu tun ist (${todoDe})`));
    const wallEmpty = noLayers(run(makeModel({ mode: 'wall', H: 5 }, [layer(0, 'active', 7, 20, 30)]), { T: 1.5 }));
    checks.push(check(!/Einbindetiefe T|embedment depth T/.test(wallEmpty.join(' ')) && /Erdwiderstand ist 0/.test(wallEmpty[0]), 'Stützmauer ohne Schicht vor der Mauer: Meldung ohne das Feld T, das es dort nicht gibt'));
    // Hinweis zu K_ph ab β_p = φ/2 (φ = 30°), mit dem Wert bei ebenem Gelände (Entscheid des Nutzers vom 25.12.2026; vorher erst
    // ab β_p > φ)
    const steepPassive = (betaP) => base({ T: 2, betaP }).warnings.find((w) => w.code === 'epPassiveSteep');
    const rising = [15, 20, 30, 30.1, 40];
    checks.push(check(rising.every((b) => steepPassive(b)) && [-20, 0, 10, 14.9].every((b) => !steepPassive(b)), `Gelände vor der Wand steigt mit φ/2 oder mehr: Hinweis zu K_ph (${rising.filter((b) => steepPassive(b)).join(', ')}°), darunter keiner`));
    const flatK = base({ T: 2 }).passive.parts[0].K;
    for (const b of rising) {
      const item = steepPassive(b);
      const [de, en] = item ? bothLangs(item) : ['', ''];
      const ownK = base({ T: 2, betaP: b }).passive.parts[0].K;
      const shown = (v) => String(Math.round(v * 1000) / 1000);
      checks.push(check(de.includes(`K_ph = ${shown(ownK)} (bei ebenem Gelände ${shown(flatK)})`) && en.includes(`K_ph = ${shown(ownK)} (level ground: ${shown(flatK)})`) && /unsichere Seite/.test(de) && /steiler an als φ/.test(de) === (b > 30),
        `β_p = ${b}°, φ = 30°: K_ph mit dem Wert bei ebenem Gelände, „steiler als φ“ nur darüber (${de || 'kein Hinweis'})`));
    }
    checks.push(check(!run(makeModel({ H: 5, T: 2, betaP: 0 }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 3, 20, 0.1)])).warnings.some((w) => w.code === 'epPassiveSteep'), 'Ebenes Gelände vor der Wand: kein Hinweis, auch bei φ nahe 0'));
    // bindig: Die Schicht kann so steil stehen, aber nur bis zu einer gewissen Höhe – Hinweis mit eigenem Text, ohne „nichtbindig“
    // (Änderungsprüfung 20.12.2026: φ = 0.1°, c = 20, β_p = 10° meldete „nichtbindiger Boden … viel zu gross“ bei 1.042 statt 1.004;
    // eine Schwelle 1.5 · K_ph(eben) liess φ = 10°, c = 0.5, β_p = 15° ohne Hinweis grün)
    const steepCohesive = (phi, c, betaP) => {
      const m = makeModel({ H: 5, T: 2, betaP }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 3, 20, phi)]);
      m.layers[1].c = c;
      return run(m).warnings.find((w) => w.code === 'epPassiveSteep');
    };
    const soft = steepCohesive(0.1, 20, 10);
    const thin = steepCohesive(10, 0.5, 15);
    const stiff = steepCohesive(30, 5, 40);
    const stiffText = stiff ? [MESSAGES.epPassiveSteep].map((fn) => { const before = lang(); setLanguage('de', { store: false }); const de = fn(stiff.params); setLanguage('en', { store: false }); const en = fn(stiff.params); setLanguage(before, { store: false }); return de + ' ' + en; })[0] : '';
    checks.push(check(soft && thin && stiff && !/nichtbindig|[Cc]ohesionless/.test(stiffText) && /bindige Schicht/.test(stiffText) && /cohesive layer/.test(stiffText)
      && /bei ebenem Gelände 1\.004|level ground: 1\.004/.test(MESSAGES.epPassiveSteep(soft.params)),
      `bindige passive Schicht mit β_p > φ: Hinweis immer, ohne „nichtbindig“, mit K_ph bei ebenem Gelände (${[soft, thin, stiff].map((w) => (w ? 'ja' : 'nein')).join(' / ')})`));
    const ignored = base({ T: 2, passiveFromActive: true });
    checks.push(check(ignored.passive.source === 'own' && codes(ignored.warnings).includes('epPassiveFromActiveIgnored'), 'passiveFromActive mit eigenen passiven Schichten: eigene gelten, Hinweis'));
    const tOpt = run(makeModel({ H: 5, T: 0, mode: 'wall' }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 1, 20, 30)]), { T: 1.5 });
    const tOff = run(makeModel({ H: 5, T: 3 }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 1, 20, 30)]), { T: 0 });
    checks.push(check(tOpt.T === 1.5 && tOpt.bottomActive === 6.5 && tOpt.passive && near(tOpt.passive.parts[0].h, 1.5) && tOff.passive === null && tOff.T === 0, 'options.T überschreibt model.T (Stützmauer)'));
    const blocked = run(makeModel({ H: 5 }, [layer(0, 'active', 5, 20, null)]));
    checks.push(check(!blocked.ok && codes(blocked.errors).includes('epInputInvalid') && blocked.active === null && blocked.issues.length === 1, 'Ungültige Eingabe: kein Ergebnis, Fehler epInputInvalid'));
    const me = makeModel({ H: 5 }, [layer(0, 'active', 5, 20, 30), layer(1, 'passive', 1, 5, 30)]);
    me.layers[0].ME = -1;
    const meEp = run(me);
    checks.push(check(meEp.ok && meEp.issues.length === 2, 'M_E und unbenutzte passive Schicht (T = 0) blockieren den Erddruck nicht'));
    groups.push({ title: 'Erddruck: Einbindung, Fortsetzung, passive Seite', checks });
  }
  {
    const checks = [];
    const m = makeModel({ mode: 'atRest', H: 3, T: 2, q: 5, gws: 2 }, [layer(0, 'active', 1.2, 18, 30), layer(1, 'active', 1.8, 20, 35, 5), layer(2, 'passive', 1, 20, 30)]);
    const ep = run(m);
    const k1 = jakyK0(30);
    const k2 = jakyK0(35);
    const e1 = 0.5 * (k1 * 5 + k1 * (5 + 18 * 1.2)) * 1.2;
    const sv2 = 5 + 18 * 1.2;
    const e2 = 0.5 * (k2 * sv2 + k2 * (sv2 + 20 * 0.8)) * 0.8;
    const sv3 = sv2 + 20 * 0.8;
    const e3 = 0.5 * (k2 * sv3 + k2 * (sv3 + 10 * 1)) * 1;
    checks.push(check(ep.ok && ep.active === null && ep.passive === null && ep.atRest && ep.T === 0 && ep.bottomActive === 3, 'Ruhedruck: nur bis H, ohne passive Seite, T unberücksichtigt'));
    checks.push(check(ep.atRest.parts.length === 3 && ep.atRest.parts.every((p) => p.Ec === 0 && p.net === null && p.alpha === null) && ep.atRest.parts[0].K === k1 && near(ep.atRest.E, e1 + e2 + e3, 1e-9), `Ruhedruck: K0 = 1 − sin φ, ohne Kohäsion, E_0h = ${f(ep.atRest.E, 3)}`));
    checks.push(check(near(ep.water.E, 5) && ep.water.parts.length === 1 && ep.polygon.atRest && ep.polygon.atRest.theta === 0 && ep.polygon.atRest.Ev === 0 && near(ep.polygon.atRest.Eh, ep.atRest.E + 5), 'Ruhedruck: Wasserdreieck bis H, θ = 0'));
    checks.push(check(['epAtRestNoPassive', 'epAtRestCohesion'].every((code) => codes(ep.warnings).includes(code)) && !codes(ep.warnings).includes('epAtRestAngles'), 'Ruhedruck: Hinweise zu Einbindung und Kohäsion'));
    const tilted = run(makeModel({ mode: 'atRest', H: 3, alpha: 10, beta: 5 }, [layer(0, 'active', 3, 18, 30)]));
    checks.push(check(codes(tilted.warnings).includes('epAtRestAngles') && Math.abs(tilted.polygon.atRest.theta) === 0 && near(tilted.polygon.atRest.E, tilted.atRest.E, 1e-12), 'Ruhedruck mit α, β (Felder ausgeblendet): Hinweis, beide wirken nicht, E_0 = E_0h'));

    const sp = run(makeModel({ mode: 'sheetPile', H: 4, T: 3, gws: 2, alphaP: 0, betaP: 0 }, [layer(0, 'active', 7, 20, 30)]));
    const kph = roundK(coulombKph({ phi: 30 }));
    checks.push(check(sp.ok && sp.passive.source === 'active' && sp.passive.parts.length === 1 && sp.passive.parts[0].piece === 2 && near(sp.passive.E, 0.5 * kph * 10 * 9, 1e-9), 'Spundwand ohne passive Schichten: Aktivprofil (nasser Teil) unter der Sohle'));
    checks.push(check(near(sp.polygon.passive.theta, -10) && sp.polygon.passive.deltaRatio === -1 / 3 && sp.passive.parts[0].delta === -10 && near(sp.ratio.value, sp.polygon.passive.Eh / sp.polygon.active.Eh, 1e-12), 'Passiv: δ_p = −φ/3, θ = δ_p − α_p; Verhältnis mit E_ah inkl. Wasser'));
    const spOwn = run(makeModel({ mode: 'sheetPile', H: 4, T: 3 }, [layer(0, 'active', 7, 20, 30), layer(1, 'passive', 1, 18, 36, 5)]));
    checks.push(check(spOwn.passive.source === 'own' && spOwn.passive.parts[0].phi === 36 && codes(spOwn.warnings).includes('epPassivePhiHigh') && spOwn.passive.parts[0].governs === 'net', 'Spundwand mit eigener passiver Schicht: diese gilt; φ > 35° gibt einen Hinweis'));
    const earthOnly = run(makeModel({ mode: 'earth', H: 4, T: 3 }, [layer(0, 'active', 7, 20, 30)]));
    checks.push(check(earthOnly.passive.parts.length === 0, 'Erddruck ohne passive Schichten: kein Aktivprofil-Ersatz'));
    const req = makeModel({ H: 4, T: 3, ratioRequired: 50 }, [layer(0, 'active', 7, 20, 30), layer(1, 'passive', 3, 20, 30)]);
    const r1 = run(req);
    req.ratioRequired = 1.35;
    const r2 = run(req);
    checks.push(check(r1.ratio.required === 50 && !r1.ratio.ok && r2.ratio.ok && near(r1.ratio.value, r2.ratio.value), 'E_ph / E_ah mit model.ratioRequired'));
    groups.push({ title: 'Erddruck: Ruhedruck, Spundwand, Verhältnis', checks });
  }
  {
    const checks = [];
    const t0none = run(makeModel({ H: 4, q: 50 }, [layer(0, 'active', 4, 20, 30, 5)])).active.parts[0];
    checks.push(check(t0none.net.t0 === null && !t0none.net.tension, 'Kein Druckbeginn, wenn der Netto-Druck schon oben positiv ist'));
    const t0all = run(makeModel({ H: 2, q: 0 }, [layer(0, 'active', 2, 18, 30, 40)])).active.parts[0];
    checks.push(check(t0all.net.t0 === null && t0all.E === 0 && t0all.net.tension && t0all.zRel === 0, 'Kein Druckbeginn, wenn die ganze Teilschicht unter Zug steht (E = 0)'));
    const wetT0 = run(makeModel({ H: 6, q: 0, gws: 2 }, [layer(0, 'active', 6, 20, 30, 12)])).active.parts;
    const dryTop = wetT0[0];
    const wetPart = wetT0[1];
    const expected = (2 * 12 * Math.sqrt(wetPart.K) - wetPart.eTop) / (10 * wetPart.K);
    checks.push(check(dryTop.net.t0 === null && near(wetPart.net.t0, expected, 1e-12) && wetPart.net.t0 > 0 && wetPart.net.t0 < wetPart.h, 'Druckbeginn mit der Wichte der Teilschicht (γ\' unter GWS)'));
    const highPhi = run(makeModel({ H: 4, beta: 42, minPressure: true }, [layer(0, 'active', 4, 20, 45, 5)]));
    checks.push(check(highPhi.ok && codes(highPhi.warnings).includes('epMinPressureUndefined') && highPhi.active.parts[0].min === null, 'Mindesterddruck mit β > 40° nicht definiert: Hinweis, nicht angesetzt'));
    const phi45 = run(makeModel({ H: 4, minPressure: true }, [layer(0, 'active', 4, 20, 45, 5)]));
    checks.push(check(codes(phi45.warnings).includes('epMinPressurePhiHigh') && phi45.active.parts[0].governs === 'min', 'Mindesterddruck bei φ > 40°: Hinweis (K(40°) > K(φ))'));
    const noMin = run(makeModel({ H: 4, q: 0, minPressure: false }, [layer(0, 'active', 4, 20, 30, 10)])).active.parts[0];
    checks.push(check(noMin.Kmin === null && noMin.min === null && noMin.governs === 'net', 'Ohne model.minPressure kein Mindesterddruck'));
    const m = defaultModel();
    const copy = clone(m);
    computeEarthPressure(m);
    computeEarthPressure(m, { T: 3 });
    checks.push(check(JSON.stringify(m) === JSON.stringify(copy), 'computeEarthPressure verändert das Modell nicht'));
    groups.push({ title: 'Erddruck: Kohäsion und Mindesterddruck', checks });
  }
  {
    // Prüfrunde 26-12, Fragen 6 und 7: gerechnet wird wie im Skript (der Lösungsweg zeigt dazu je einen Satz, siehe
    // tests-solution.js). Eigene Zahlen.
    const checks = [];
    // Kohäsion: e_c = 2·c·√K_ah mit dem K_ah der jeweiligen Wandreibung, auch bei δ ≠ 0 kein eigener Kohäsionsbeiwert
    const cohesive = (delta) => run(makeModel({ H: 4.5, q: 0, delta }, [layer(0, 'active', 4.5, 19, 28, 7)])).active.parts[0];
    const parts = ['0', '1/3', '2/3'].map(cohesive);
    checks.push(check(parts.every((p) => near(p.sigmaC, 2 * 7 * Math.sqrt(p.K), 1e-12) && near(p.Ec, p.sigmaC * 4.5, 1e-12)) && parts[0].K > parts[1].K && parts[1].K > parts[2].K,
      `Kohäsion mit Wandreibung: e_c = 2·c·√K_ah für δ = 0, φ/3, 2φ/3 (${parts.map((p) => f(p.sigmaC, 3)).join(' / ')} kN/m²)`));
    // Auflast bei α, β > 0: zählt mit dem K_ah des Bodengewichts, e_oben = K_ah · q und ΔE = K_ah · q · h
    const tilted = (q) => run(makeModel({ H: 5, q, alpha: 9, beta: 14, delta: '2/3' }, [layer(0, 'active', 5, 18, 31)]));
    const withQ = tilted(18);
    const noQ = tilted(0);
    const top = withQ.active.parts[0];
    checks.push(check(withQ.ok && top.alpha === 9 && top.beta === 14 && near(top.eTop, top.K * 18, 1e-12) && near(withQ.active.E - noQ.active.E, top.K * 18 * 5, 1e-9),
      `Auflast bei α = 9°, β = 14°: e_oben = K_ah·q = ${f(top.eTop, 3)} kN/m², Anteil K_ah·q·h = ${f(withQ.active.E - noQ.active.E, 3)} kN/m`));
    groups.push({ title: 'Erddruck: Rechnung wie im Skript (Prüfrunde 26-12, Fragen 6 und 7)', checks });
  }
  return groups;
}

// ---------- 6. Meldungen ----------

function messageGroups() {
  const checks = [];
  const samples = {
    epInputInvalid: { count: 2 },
    epActiveProfileShort: { depth: 9, value: 7.5 },
    epPassiveProfileShort: { depth: 9, value: 8 },
    epKUndefined: { side: 'passive', layer: 2, phi: 25, alpha: -10, beta: -30 },
    epPolygonSingular: { side: 'active', value: 90 },
    epPassivePhiHigh: { layer: 1, phi: 37.5 },
    epPassiveSteep: { layer: 1, phi: 32.5, beta: 40, value: 156.888 },
    epPassiveTilt: { layer: 1, phi: 30, alpha: 10, value: 5.398, upright: 4.08 },
    epPassiveTiltCohesion: { layer: 1, alpha: -20, c: 5 },
    epMinPressureUndefined: { layer: 1, phi: 40 },
    epMinPressurePhiHigh: { layer: 1, phi: 45 },
  };
  let both = 0;
  const codesAll = Object.keys(MESSAGES);
  for (const code of codesAll) {
    const params = samples[code] || {};
    setLanguage('de', { store: false });
    const de = message({ code, params });
    const deEmpty = MESSAGES[code]({});
    setLanguage('en', { store: false });
    const en = message({ code, params });
    const enEmpty = MESSAGES[code]({});
    setLanguage('de', { store: false });
    const fine = [de, en, deEmpty, enEmpty].every((text) => typeof text === 'string' && text.length > 10 && !/undefined|NaN|null/.test(text)) && de !== en;
    if (fine) both++; else checks.push(check(false, `Meldung ${code}: DE „${de}“ / EN „${en}“`));
  }
  checks.push(check(both === codesAll.length && codesAll.every((code) => code.startsWith('ep')), `${both}/${codesAll.length} Meldungen in DE und EN, Präfix ep`));
  const missing = [...seenCodes].filter((code) => !MESSAGES[code]);
  checks.push(check(missing.length === 0, `Alle in den Tests erzeugten Codes haben einen Text (${seenCodes.size} Codes${missing.length ? ', fehlt: ' + missing.join(', ') : ''})`));
  setLanguage('en', { store: false });
  const en = message({ code: 'epKUndefined', params: samples.epKUndefined });
  setLanguage('de', { store: false });
  const de = message({ code: 'epKUndefined', params: samples.epKUndefined });
  checks.push(check(de.includes('passiv') && de.includes('−30') && en.includes('passive') && en.includes('−30'), 'Meldung mit Parametern (Seite, negatives β mit echtem Minus)'));
  const before = lang();
  setLanguage('de', { store: false });
  const front = message({ code: 'epKUndefined', params: { side: 'passive', layer: 1, phi: 45, alpha: 0, beta: 30 } });
  setLanguage(before, { store: false });
  checks.push(check(front.includes('Gelände vor der Wand zu steil für dieses φ') && !front.includes('steiler als φ'), 'Beiwert nicht definiert, vor der Wand: eigener Grund (φ = 45°, β_p = 30° ist nicht steiler als φ)'));
  // φ + α ≥ 90°: kein Erdkeil mehr. Die Formel stiege wieder an (φ = 60°, α = 45°: 0.03 statt 0)
  checks.push(check(near(coulombKah({ phi: 60, alpha: 29.9 }), 0, 1e-4) && [[60, 30], [60, 45], [50, 44], [45, 45]].every(([phi, alpha]) => Number.isNaN(coulombKah({ phi, alpha }))) && coulombKah({ phi: 30, alpha: 45 }) > 0, 'K_ah: ab φ + α = 90° nicht definiert, darunter läuft er gegen 0'));
  const behind = message({ code: 'epKUndefined', params: { side: 'active', layer: 1, phi: 45, alpha: 45, beta: 0 } });
  checks.push(check(behind.includes('Gelände steiler als φ oder Wand zu stark geneigt') && en.includes('ground in front of the wall too steep for this φ or wall too strongly inclined'), 'Beiwert nicht definiert: Die Meldung nennt beide Gründe (Gelände, Wandneigung)'));
  return [{ title: 'Erddruck: Meldungen DE/EN', checks }];
}

export function testGroups() {
  return [
    ...referenceGroups(),
    ...coulombGroups(),
    ...randomGroups(),
    ...edgeGroups(),
    ...messageGroups(),
  ];
}
