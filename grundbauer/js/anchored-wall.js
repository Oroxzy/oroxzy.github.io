// Mehrfach verankerte Baugrubenwand: 1 bis 5 Ankerlagen in freier Tiefe, geschichteter Boden, Grundwasser, jeder
// Bauzustand für sich. Läuft ohne DOM. Schema: docs/web/schema-spundwand.md, Abschnitt „Mehrfach verankert“.
//
// Vorbemessung, keine Ausführungsstatik (Entscheid des Nutzers 24.12.2026: Durchlaufträger mit Bauzuständen).
//   Erddruck      je Schicht aus earth-pressure.js (Coulomb, γ′ unter dem GWS, Kohäsion ohne Zug). Mindesterddruck: In jeder
//                 Tiefe zählt der grössere der beiden Drücke (so rechnet auch earth-pressure.js seit dem 26.12.2026)
//   Umlagerung    f · E_ah(0…h) von OK Gelände bis zur Aushubsohle neu verteilt, f = 1.3 (Terzaghi/Peck; FHWA GEC 4, 5.2:
//                 Summe des aktiven Erddrucks über alle Schichten mal 1.3). Die Auflast q steckt in E_ah. Zwei Figuren:
//                 Rechteck e = f·E_ah/h ('rect') und Trapez ('trap'): Anstieg von 0 bis 2/3 der Tiefe des obersten
//                 Ankers, Abfall auf 0 über die untersten 2/3 des Felds zwischen unterstem Anker und Sohle,
//                 e = f·E_ah / (h − z_1/3 − (h − z_k)/3). Das Rechteck belastet den obersten Anker und den Fuss mehr, das
//                 Trapez die Lagen dazwischen (FHWA-Beispiel 1: Anker 2 Trapez 172, Rechteck 130 kN/m). Keine liegt immer
//                 auf der sicheren Seite: Standard sind beide ('both'), der grössere Wert zählt
//   Wasser        getrennt, nicht umgelagert und nicht erhöht: Dreieck vom GWS bis zur Sohle, darunter konstant (innen
//                 bis zur Sohle abgesenkt, ohne Umströmung)
//   Träger        Durchlaufträger mit konstantem EI auf starren Auflagern (Anker und Fuss), Dreimomentengleichung
//   Fuss          im Lastnullpunkt unter der Sohle ('zero': γ_G·(e_a + w) = e_p / 1.5, Ersatzbalken nach Blum) oder in der
//                 Aushubsohle ('sole', FHWA GEC 4: nur für tragfähigen Boden). Vorgabe ist 'zero': Mit 'sole' waren Moment
//                 und Ankerkraft bei Grundwasser und mittelfestem Boden bis zur Hälfte kleiner als mit gebettetem Fuss
//                 (Prüfung 24.12.2026). Oder gar keines ('none', Entscheid des Nutzers 25.12.2026): Die Wand hängt nur an den
//                 Lagen und ragt unten als Kragarm bis zur Sohle, wie im Grabenverbau. Gerechnet ist nur der Endzustand; der
//                 Hinweis spAnchorFreeOnly sagt, dass die Bauzustände fehlen
//   Bauzustände   0: Voraushub ohne Anker (Kragwand mit klassischem Erddruck); k: Anker 1…k gesetzt, Aushub bis zum Mass
//                 „Voraushub“ unter die nächste Lage; n: Aushub bis zur Sohle. Je Anker und für das Moment zählt der
//                 grösste Wert aus allen Zuständen. Ohne Vorspannung und ohne Verformungen aus früheren Zuständen
//   Einbindung    'zero': Drehpunkt, um den die Fusskraft B und der Netto-Erdwiderstand darunter im Gleichgewicht sind, um
//                 20 % verlängert (Ersatzkraft nach Blum, wie beim Voraushub), mit dem Einspannmoment dazwischen (toeMoment); 'sole': Kräftegleichgewicht unter der Sohle
//
// Vorzeichen: Lasten zur Baugrube hin positiv, Auflagerkräfte positiv, wenn sie die Wand halten. Biegemoment M positiv im
// Feld (Zug auf der Luftseite), negativ über den Ankern und unter dem Fussauflager (Zug auf der Erdseite). Alle Kräfte je Meter Wand.
import { computeEarthPressure, coulombKah, roundK } from './earth-pressure.js';
import { GAMMA_W, LIMITS, ANCHOR_SPACING, SHEET_FEET, SHEET_FIGURES, activeLayers, passiveLayers } from './model.js';

const EPS = 1e-9;
const finite = Number.isFinite;

export const PASSIVE_FACTOR = 1.5; // Abminderung des Erdwiderstands
export const TOE_FACTOR = 1.2; // Zuschlag auf die Tiefe des Drehpunkts für die Ersatzkraft am Fuss (Blum)
export const LOAD_FACTOR = 1.3; // Zuschlag bei der Umlagerung
export const OVERDIG = 0.5; // Voraushub unter die nächste Ankerlage [m]
export const MAX_ANCHORS = LIMITS.anchors;
const DIG_MAX = 5; // Voraushub ohne Anker: darüber ein Hinweis [m] (wie die unverankerte Wand nach Kap. 8)
const SOFT_PHI = 20; // weicher Boden: φ kleiner als das [°]
const SOFTER_K = 1.5; // Boden im unteren Drittel mit mehr als so viel mal grösserem K_ah als im Mittel darüber: Hinweis (Entscheid 26.12.2026)
const SOFTER_H = 0.05; // … ab dieser Dicke, als Teil von H: Eine dünnere Lage ändert die Kräfte nicht merklich
const LITTLE_E = 0.1; // Kohäsion trägt fast alles: E_ah kleiner als dieser Teil des Werts ohne Kohäsion (Entscheid 26.12.2026)
const FIRM_COVER = 1; // so viel fester Boden soll unter der nötigen Tiefe noch folgen, sonst ein Hinweis [m]
const DEPTH_STEPS = [6, 15, 30, 60]; // so viel tiefer als der Wandfuss sucht die App Lastnullpunkt und Mindesttiefe [m]

// ---------- stückweise lineare Lasten: [{ z0, z1, p0, p1 }] ----------

const at = (s, z) => s.p0 + ((s.p1 - s.p0) * (z - s.z0)) / (s.z1 - s.z0);

// Teil zwischen from und to; nur der Druck zählt (rechnerischer Zug aus Kohäsion fällt weg)
export function clipLoads(segs, from, to, positive = true) {
  const out = [];
  for (const s of segs) {
    const a = Math.max(s.z0, from);
    const b = Math.min(s.z1, to);
    if (b - a <= EPS) continue;
    const pa = at(s, a);
    const pb = at(s, b);
    if (!positive || (pa >= 0 && pb >= 0)) out.push({ z0: a, z1: b, p0: pa, p1: pb });
    else if (pa > 0 || pb > 0) {
      const z = a + ((b - a) * pa) / (pa - pb);
      out.push(pa > 0 ? { z0: a, z1: z, p0: pa, p1: 0 } : { z0: z, z1: b, p0: 0, p1: pb });
    }
  }
  return out;
}

export const loadForce = (segs) => segs.reduce((sum, s) => sum + 0.5 * (s.p0 + s.p1) * (s.z1 - s.z0), 0);

// ∫ p · (z − s) ds über alles, was oberhalb von z liegt
export function loadMoment(segs, z) {
  let sum = 0;
  for (const s of clipLoads(segs, -Infinity, z, false)) {
    const l = s.z1 - s.z0;
    sum += s.p0 * l * (z - s.z0 - l / 2) + 0.5 * (s.p1 - s.p0) * l * (z - s.z0 - (2 * l) / 3);
  }
  return sum;
}

// Mehrere Lasten mit Faktoren zu einer zusammenzählen, an allen Knicken und Sprüngen geteilt
export function addLoads(items, from, to) {
  const cuts = new Set([from, to]);
  for (const { segs } of items) for (const s of segs) for (const z of [s.z0, s.z1]) if (z > from && z < to) cuts.add(z);
  const zs = [...cuts].sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > EPS);
  const out = [];
  for (let i = 0; i < zs.length - 1; i++) {
    const mid = (zs[i] + zs[i + 1]) / 2;
    let p0 = 0;
    let p1 = 0;
    for (const { segs, f = 1 } of items) {
      for (const s of segs) {
        if (mid <= s.z0 || mid >= s.z1) continue;
        p0 += f * at(s, zs[i]);
        p1 += f * at(s, zs[i + 1]);
      }
    }
    out.push({ z0: zs[i], z1: zs[i + 1], p0, p1 });
  }
  return out;
}

// ∫ p(z) · g(z) dz mit drei Gauss-Punkten je Stück: genau bis Grad 5 (hier höchstens 4)
const GAUSS = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
function integrate(segs, g) {
  let sum = 0;
  for (const s of segs) {
    const half = (s.z1 - s.z0) / 2;
    const mid = (s.z1 + s.z0) / 2;
    for (const [x, w] of GAUSS) sum += w * half * at(s, mid + half * x) * g(mid + half * x);
  }
  return sum;
}

// ---------- Durchlaufträger ----------

// Träger von z = 0 bis zum Ende der Last, Kragarm über dem ersten und unter dem letzten Auflager. supports aufsteigend,
// mindestens zwei; endet die Last am letzten (Fuss), ist er dort gelenkig. Dreimomentengleichung: M_{j−1}·l_j + 2·M_j·(l_j + l_{j+1}) + M_{j+1}·l_{j+1} = −(R_j + L_{j+1})
// mit R = ∫ p·x·(l² − x²)/l dx (rechtes Ende) und L = ∫ p·x̄·(l² − x̄²)/l dx (linkes Ende, x̄ = l − x).
// Rückgabe: { reactions, M (Stützmomente), spans: [{ from, to, l, V, R, L, load, Mmax, zMax }], moment(z), max }
export function solveBeam(supports, loads) {
  const n = supports.length;
  const spans = [];
  for (let i = 0; i < n - 1; i++) {
    const from = supports[i];
    const to = supports[i + 1];
    const l = to - from;
    const part = clipLoads(loads, from, to, false);
    spans.push({
      from, to, l, load: part,
      R: integrate(part, (z) => ((z - from) * (l * l - (z - from) ** 2)) / l),
      L: integrate(part, (z) => ((to - z) * (l * l - (to - z) ** 2)) / l),
    });
  }
  const M = new Array(n).fill(0);
  M[0] = -loadMoment(loads, supports[0]);
  // Last unter dem letzten Auflager (Wand ohne Fussauflager): Stützmoment des unteren Kragarms
  const tail = clipLoads(loads, supports[n - 1], Infinity, false);
  const tailMoment = (z) => -integrate(clipLoads(tail, z, Infinity, false), (x) => x - z);
  if (tail.length) M[n - 1] = tailMoment(supports[n - 1]);
  // Dreiecksform: Unbekannte sind die Momente über den inneren Auflagern 1 … n−2
  const c = [];
  const r = [];
  for (let j = 1; j < n - 1; j++) {
    const a = spans[j - 1].l;
    const b = spans[j].l;
    let rhs = -(spans[j - 1].R + spans[j].L);
    let diag = 2 * (a + b);
    if (j === 1) rhs -= M[0] * a;
    else {
      diag -= a * c[j - 2];
      rhs -= a * r[j - 2];
    }
    if (j === n - 2) rhs -= M[n - 1] * b;
    c.push(b / diag);
    r.push(rhs / diag);
  }
  for (let j = n - 2; j >= 1; j--) M[j] = r[j - 1] - (j < n - 2 ? c[j - 1] * M[j + 1] : 0);

  // Querkraft rechts jedes Auflagers, Auflagerkräfte = Sprung der Querkraft
  const reactions = new Array(n).fill(0);
  let left = -loadForce(clipLoads(loads, -Infinity, supports[0], false));
  spans.forEach((s, i) => {
    s.V = (M[i + 1] - M[i]) / s.l + integrate(s.load, (z) => (s.to - z) / s.l);
    reactions[i] = s.V - left;
    left = s.V - loadForce(s.load);
  });
  reactions[n - 1] = -left + loadForce(tail);

  const moment = (z) => {
    if (z <= supports[0]) return -loadMoment(loads, z);
    if (tail.length && z >= supports[n - 1]) return tailMoment(z);
    const i = Math.min(spans.length - 1, supports.findIndex((s, k) => k > 0 && z <= s + EPS) - 1);
    const s = spans[i < 0 ? spans.length - 1 : i];
    return M[spans.indexOf(s)] + s.V * (z - s.from) - loadMoment(s.load, z);
  };
  // Grösstes Feldmoment: dort ist die Querkraft null
  let max = { M: 0, z: supports[0] };
  const better = (value, z) => { if (Math.abs(value) > Math.abs(max.M) + 1e-12) max = { M: value, z }; };
  supports.forEach((z, i) => better(M[i], z));
  for (const s of spans) {
    s.Mmax = -Infinity;
    s.zMax = null;
    let V = s.V;
    const test = (z) => {
      const value = moment(z);
      if (value > s.Mmax) { s.Mmax = value; s.zMax = z; }
      better(value, z);
    };
    for (const p of s.load) {
      for (const x of rootsOf(V, p)) test(p.z0 + x);
      V -= 0.5 * (p.p0 + p.p1) * (p.z1 - p.z0);
    }
    if (s.zMax === null) { // kein Nullpunkt der Querkraft im Feld: grösser ist eines der Stützmomente
      const i = supports.indexOf(s.from);
      s.Mmax = Math.max(M[i], M[i + 1]);
      s.zMax = M[i] >= M[i + 1] ? s.from : s.to;
    }
  }
  return { supports, reactions, M, spans, moment, max };
}

// Stellen x in 0 … Länge, an denen V − ∫ p null wird (p linear)
function rootsOf(V, s) {
  const l = s.z1 - s.z0;
  const b = (s.p1 - s.p0) / l;
  const inside = (x) => finite(x) && x >= -EPS && x <= l + EPS;
  if (Math.abs(b) < 1e-12) return Math.abs(s.p0) < 1e-12 ? [] : [V / s.p0].filter(inside);
  const disc = s.p0 * s.p0 + 2 * b * V;
  if (disc < 0) return [];
  const root = Math.sqrt(disc);
  return [(-s.p0 + root) / b, (-s.p0 - root) / b].filter(inside);
}

// ---------- Erddruck eines Bauzustands ----------

const segsOf = (side) => (side ? side.parts.filter((p) => p.h > EPS).map((p) => ({ z0: p.top, z1: p.bottom, p0: p.pTop, p1: p.pBottom })) : []);

// Boden vor der Wand, wenn erst bis h ausgehoben ist: die aktiven Schichten zwischen h und H, darunter die eigenen
// passiven Schichten. Ohne eigene passive Schichten gilt vor der Wand ohnehin das aktive Profil.
function layersAt(model, h) {
  const own = passiveLayers(model);
  if (!own.length || h >= model.H - EPS) return model.layers;
  const act = activeLayers(model);
  const front = [];
  let top = 0;
  let from = h;
  act.forEach((layer, i) => {
    const bottom = i === act.length - 1 && model.continueLast !== false ? Math.max(model.H, top + layer.h) : top + layer.h;
    const b = Math.min(bottom, model.H);
    // Reste unter der kleinsten Schichtdicke (1 cm) gehen in der nächsten Schicht auf: Sonst wies der Erddruck sie als ungültig ab.
    // Genau 1 cm zählt mit, das ist bei Eingaben auf cm der kleinste Rest (Rechenprüfung 26.12.2026: M 8 % zu klein)
    if (b - from >= LIMITS.h[0] - EPS) {
      front.push({ ...layer, id: `front-${layer.id}`, side: 'passive', h: Math.max(LIMITS.h[0], b - from) });
      from = b;
    }
    top = bottom;
  });
  const [first, ...rest] = own;
  return [...act, ...front, { ...first, h: first.h + Math.max(0, model.H - from) }, ...rest];
}

// Aktiver Druck als Lasten. Mit Kohäsion zählt der Zug nicht; ist der Mindesterddruck (φ = 40° ohne Kohäsion) eingeschaltet,
// gilt in jeder Tiefe der grössere der beiden Drücke: earth-pressure.js teilt die Schicht dort, wo sie sich kreuzen. Jedes Stück nennt seine Teilschicht (part), den verwendeten Beiwert K
// und ob es der Mindesterddruck ist (min)
export function activeLoads(ep) {
  const out = [];
  for (const part of ep.active.parts) {
    if (!(part.h > EPS)) continue;
    const line = (a, b) => ({ z0: part.top, z1: part.bottom, p0: a, p1: b });
    const own = part.net ? line(part.net.top, part.net.bottom) : line(part.pTop, part.pBottom);
    const add = (segs, min) => { for (const s of segs) out.push({ ...s, part, K: min ? part.Kmin : part.K, min }); };
    const min = part.governs === 'min';
    add(clipLoads([min ? line(part.min.top, part.min.bottom) : own], -Infinity, Infinity), min);
  }
  return out;
}

// Aktiver Druck, abgeminderter Erdwiderstand und Netto-Wasserdruck bis zur Tiefe D für den Aushub h
function pressures(model, h, D, last) {
  const stage = { ...model, mode: 'sheetPile', H: h, T: D - h, layers: layersAt(model, h), pSole: last ? model.pSole : 0 };
  const ep = computeEarthPressure(stage);
  if (!ep.ok) return { ok: false, errors: ep.errors };
  const gws = finite(model.gws) ? model.gws : null;
  const w = gws !== null && gws < h - EPS ? GAMMA_W * (h - gws) : 0;
  const water = w > 0 ? [{ z0: gws, z1: h, p0: 0, p1: w }, { z0: h, z1: D, p0: w, p1: w }] : [];
  const loads = activeLoads(ep);
  return { ok: true, ep, loads, active: clipLoads(loads, 0, D), passive: clipLoads(segsOf(ep.passive), h, D), water, w };
}

// So tief reicht der eingegebene Boden (ohne „Unterste Schicht fortsetzen“), sonst unbegrenzt
export function soilDepth(model) {
  if (model.continueLast !== false) return Infinity;
  const sum = (layers) => layers.reduce((total, layer) => total + layer.h, 0);
  const own = passiveLayers(model);
  return Math.min(sum(activeLayers(model)), own.length ? model.H + sum(own) : Infinity);
}
// Wirkt Kohäsion in diesem Zustand? Nur Schichten bis zum nötigen Fuss zählen. Liegt der Fuss in der Sohle, zählt die Schicht
// gleich darunter: Sie hält ihn dann (Änderungsprüfung 26.12.2026)
export function cohesionActs(stage, side, H, which = () => true) {
  const from = side === 'passive' ? stage.h : 0;
  const to = Math.max(finite(stage.Dreq) ? stage.Dreq : H, stage.free ? 0 : stage.h + 1e-3); // ohne Fussauflager endet die Last in der Sohle
  return stage.pressures.ep[side].parts.some((p) => p.c > 0 && which(p.phi) && p.top < to - EPS && p.bottom > from + EPS);
}
// Weicher Boden (φ < SOFT_PHI) zwischen from und to, zusammenhängend mindestens min dick: sein kleinster φ, sonst Infinity.
// Die erste der Schichten beginnt in der Tiefe top
function softest(model, layers, top, from, to, min) {
  let z = top;
  let run = 0;
  let low = Infinity;
  let phi = Infinity;
  layers.forEach((layer, i) => {
    const end = i === layers.length - 1 && model.continueLast !== false ? Infinity : z + layer.h;
    const part = Math.max(0, Math.min(end, to) - Math.max(z, from));
    z = end;
    if (!(part > EPS)) return;
    run = layer.phi < SOFT_PHI ? run + part : 0;
    low = layer.phi < SOFT_PHI ? Math.min(low, layer.phi) : Infinity;
    if (run > EPS && run >= min - EPS) phi = Math.min(phi, low);
  });
  return phi;
}
// Beiwert K_ah hinter der Wand für einen Reibungswinkel (senkrechte Wand, waagrechtes Gelände), gerundet wie im Erddruck
export const wallKah = (model, phi) => roundK(coulombKah({ alpha: 0, beta: 0, phi, deltaRatio: model.delta }));

// Deutlich weicherer Boden im unteren Drittel der Wand: Die Umlagerung verteilt seinen Druck auf die ganze Höhe, die unteren Anker
// bekommen dann zu wenig. Verglichen wird K_ah einer Schicht mit dem Mittel aller Schichten darüber (nach Dicke). Gleicher Boden
// in mehreren Schichten zählt als eine. Rückgabe { phi, K, above } der Schicht mit dem grössten Verhältnis oder null
export function softerBelow(model) {
  const { H } = model;
  const act = activeLayers(model);
  const parts = [];
  let z = 0;
  act.forEach((layer, i) => {
    const end = Math.min(H, i === act.length - 1 && model.continueLast !== false ? H : z + layer.h);
    const last = parts[parts.length - 1];
    if (end > z + EPS && last && last.phi === layer.phi) last.bottom = end;
    else if (end > z + EPS) parts.push({ top: z, bottom: end, phi: layer.phi, K: wallKah(model, layer.phi) });
    z = Math.max(z, end);
  });
  let best = null;
  let sum = 0;
  parts.forEach((part, i) => {
    if (i > 0) {
      const above = sum / part.top;
      const thick = part.bottom - Math.max(part.top, (2 * H) / 3);
      if (part.K > SOFTER_K * above + EPS && thick >= SOFTER_H * H - EPS && (!best || part.K / above > best.K / best.above + EPS)) best = { phi: part.phi, K: part.K, above };
    }
    sum += part.K * (part.bottom - part.top);
  });
  return best;
}
// Tiefen, bis zu denen die App nacheinander rechnet: zuerst bis zum Wandfuss, dann immer tiefer
function searchDepths(model, depth) {
  const limit = Math.max(depth, soilDepth(model));
  const list = [0, ...DEPTH_STEPS].map((more) => Math.min(depth + more, limit));
  return { limit, list: list.filter((D, i) => i === 0 || D > list[i - 1] + EPS), short: limit <= depth + DEPTH_STEPS[DEPTH_STEPS.length - 1] };
}

// Erste Tiefe, ab der start + ∫ p dz (p stückweise linear) null oder positiv ist; start ≤ 0
function firstBalance(segs, start) {
  let sum = start;
  if (sum >= -1e-9 && segs.length && segs[0].p0 >= -EPS) return segs[0].z0;
  for (const s of segs) {
    const next = sum + 0.5 * (s.p0 + s.p1) * (s.z1 - s.z0);
    // sum + p0·x + b·x²/2 = 0: dieselbe Gleichung wie V − ∫ p mit V = −sum. Beginnt es bei 0 und fällt zuerst, zählt der
    // Anfang nicht als Lösung
    const from = sum >= -1e-9 && s.p0 < 0 ? 1e-7 : 0;
    const xs = rootsOf(-sum, s).filter((x) => x >= from).sort((a, b) => a - b);
    if (xs.length) return s.z0 + xs[0];
    if (next >= 0) return s.z1;
    sum = next;
  }
  return null;
}

// An den Nullstellen geteilt: In jedem Stück hat der Druck nur ein Vorzeichen
function splitSigns(segs) {
  const out = [];
  for (const s of segs) {
    if (s.p0 * s.p1 >= 0) out.push(s);
    else {
      const z = s.z0 + ((s.z1 - s.z0) * s.p0) / (s.p0 - s.p1);
      out.push({ z0: s.z0, z1: z, p0: s.p0, p1: 0 }, { z0: z, z1: s.z1, p0: 0, p1: s.p1 });
    }
  }
  return out;
}

// Lastnullpunkte: Tiefen, ab denen der Erdwiderstand den Druck von hinten übertrifft (net = Überschuss, nach splitSigns)
function zeroDepths(net) {
  const out = [];
  net.forEach((s, i) => {
    const up = s.p0 + s.p1 > EPS;
    const was = i > 0 && net[i - 1].p0 + net[i - 1].p1 > EPS;
    if (up && !was) out.push(s.z0);
  });
  return out;
}

// Tiefe ab from, in der der Druck von hinten den Erdwiderstand wieder übertrifft (weichere Schicht unter einer festen); null: keine
function weakDepth(net, from) {
  const s = net.find((q) => q.z1 > from + EPS && q.p0 + q.p1 < -EPS);
  return s ? Math.max(s.z0, from) : null;
}

// Drehpunkt unter dem Lastnullpunkt zF: B · (D − zF) = ∫ net · (D − z) dz. Der Überschuss muss bis dorthin im Ganzen
// positiv bleiben – sonst sitzt das Auflager in einer zu dünnen festen Lage (Rückgabe NaN: der nächste Lastnullpunkt gilt).
// null: bis zum Ende von net noch nicht im Gleichgewicht
function turningDepth(net, zF, B) {
  if (B <= 1e-9) return zF;
  const segs = clipLoads(net, zF, Infinity, false);
  const M = (D) => loadMoment(segs, D) - B * (D - zF);
  let F = 0;
  let lo = zF;
  for (const s of segs) {
    for (const x of [...rootsOf(B - F, s).filter((v) => v > 1e-9), s.z1 - s.z0].sort((a, b) => a - b)) {
      const D = s.z0 + x;
      if (M(D) < 0 || D <= lo) { lo = Math.max(lo, D); continue; }
      let hi = D;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (M(mid) < 0) lo = mid;
        else hi = mid;
      }
      return hi;
    }
    F += 0.5 * (s.p0 + s.p1) * (s.z1 - s.z0);
    if (F < -1e-9) return NaN;
  }
  return null;
}

// Einspannmoment unter dem Fussauflager: Von zF bis zum Drehpunkt D0 hält der Boden die Fusskraft B, dazwischen biegt sich die
// Wand noch einmal: M(z) = ∫ net · (z − s) ds − B · (z − zF), null in zF und D0, dazwischen negativ (Zug auf der Erdseite).
// Am grössten, wo die Querkraft null ist (∫ net = B). Fehlte bis zur Prüfrunde vom 24.12.2026: In rund 5 % der Fälle ist es
// grösser als alle Momente darüber. Rückgabe { M, z, moment(z) } oder null (keine Fusskraft)
function toeMoment(net, zF, D0, B) {
  if (!(B > 1e-9) || !(D0 > zF + EPS)) return null;
  const segs = clipLoads(net, zF, D0, false);
  const moment = (z) => loadMoment(segs, z) - B * (z - zF);
  const best = { M: 0, z: zF, moment };
  let V = B;
  for (const s of segs) {
    for (const x of rootsOf(V, s)) {
      const M = moment(s.z0 + x);
      if (M < best.M) { best.M = M; best.z = s.z0 + x; }
    }
    V -= 0.5 * (s.p0 + s.p1) * (s.z1 - s.z0);
  }
  return best;
}

// ---------- Bauzustände ----------

// Voraushub ohne Anker: Kragwand mit dem klassischen Erddruck, Erdwiderstand durch 1.5. Grösstes Moment, wo die Querkraft
// null ist (mit einer weichen Schicht unter einer festen an mehreren Stellen, dann zählt die grösste bis zum Drehpunkt; steht
// die Wand nicht oder endet der eingegebene Boden vorher, die grösste bis dorthin); Einbindetiefe aus dem Drehpunkt (Moment
// null), um 20 % verlängert (vereinfachtes Verfahren nach Blum).
function cantileverStage(model, h, gammaG, depth) {
  const search = searchDepths(model, depth);
  let found = null;
  for (const D of search.list) {
    const p = pressures(model, h, D, false);
    if (!p.ok) return found || { errors: p.errors };
    const net = addLoads([{ segs: p.active, f: gammaG }, { segs: p.water, f: gammaG }, { segs: p.passive, f: -1 / PASSIVE_FACTOR }], 0, D);
    const E = loadForce(clipLoads(p.active, 0, h));
    const W = loadForce(clipLoads(p.water, 0, h));
    const zV = firstBalance(net.filter((s) => s.z0 >= h - EPS).map((s) => ({ ...s, p0: -s.p0, p1: -s.p1 })), -loadForce(clipLoads(net, 0, h, false)));
    if (zV === null) continue;
    const M = -loadMoment(net, zV);
    found = { h, E, W, w: gammaG * p.w, net, M, Mz: zV, zTurn: null, Dreq: null, pressures: p, D };
    // Drehpunkt: M wird wieder null (dort steht die Ersatzkraft). Geprüft wird auch, wo die Querkraft null ist: Vor einer
    // weichen Schicht kann M dazwischen null sein und am nächsten Knick schon wieder nicht
    let lo = zV;
    let hi = null;
    let V = 0;
    let peak = { M: loadMoment(net, zV), z: zV };
    for (const s of clipLoads(net, zV, D, false)) {
      const roots = rootsOf(-V, s);
      for (const x of [...roots, s.z1 - s.z0].filter((v) => v > 1e-7).sort((a, b) => a - b)) {
        if (hi !== null) break;
        const here = loadMoment(net, s.z0 + x);
        if (here <= 1e-9) hi = s.z0 + x;
        else lo = s.z0 + x;
        if (roots.includes(x) && here > peak.M + 1e-9) peak = { M: here, z: s.z0 + x };
      }
      V += 0.5 * (s.p0 + s.p1) * (s.z1 - s.z0);
      if (hi !== null) break;
    }
    // auch ohne Drehpunkt: Sonst stand bei zu kurz eingegebenem Boden nur die erste, kleinere Stelle da (69.45 statt 83.71 kNm/m)
    if (peak.z !== zV) {
      found.M = -peak.M;
      found.Mz = peak.z;
    }
    if (hi === null) continue;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (loadMoment(net, mid) > 0) lo = mid;
      else hi = mid;
    }
    found.zTurn = Math.abs(M) < 1e-9 ? h : hi;
    found.Dreq = h + TOE_FACTOR * (found.zTurn - h);
    return found;
  }
  if (found) found.short = search.short;
  return found || { errors: [search.short ? { code: 'spAnchorNoSupport', params: { short: true } } : { code: 'spAnchorPreDig', params: { h } }] };
}

// Halt des Fussauflagers in der rechnerischen Tiefe D0: Kräfte und Momente (um D0) aus Erdwiderstand / 1.5 (R, MR) und aus
// Fusskraft und Druck von hinten (S, MS), alles unterhalb des Fussauflagers
function footSupport(p, zFoot, D0, B, gammaG) {
  const part = (segs) => clipLoads(segs, zFoot, D0);
  const force = (segs) => loadForce(part(segs));
  const moment = (segs) => loadMoment(part(segs), D0);
  const push = Math.max(0, B);
  const [Ep, Ea, W] = [p.passive, p.active, p.water].map(force);
  const [mEp, mEa, mW] = [p.passive, p.active, p.water].map(moment);
  return {
    D0, zFoot, Ep, Ea, W, mEp, mEa, mW, arm: D0 - zFoot, B: push,
    R: Ep / PASSIVE_FACTOR, S: push + gammaG * (Ea + W), MR: mEp / PASSIVE_FACTOR, MS: push * (D0 - zFoot) + gammaG * (mEa + mW),
  };
}

// Endzustand ohne Fussauflager: nur die Lagen tragen, die Wand endet an der Sohle. Boden unter der Sohle zählt nicht mit
function freeStage(model, h, anchors, opts) {
  const p = pressures(model, h, Math.max(opts.depth, h), true);
  if (!p.ok) return { errors: p.errors };
  const result = beamResult(h, anchors, h, p, [], opts);
  // Nur zwei Lagen tragen, und eine davon müsste drücken: Die Last greift nicht zwischen den Lagen an, die Wand kippt
  if (result.anchors.some((a) => a.A < -1e-6)) {
    const below = result.zLoad > anchors[anchors.length - 1].z;
    return { errors: [{ code: 'spAnchorFreeTip', params: { nr: below ? anchors.length : 1, below } }] };
  }
  return { ...result, D0: h, Dreq: h, support: null, toe: null, atToe: false, weak: null, skipped: null };
}

// Zustand mit gesetzten Ankern: umgelagerter Erddruck, Wasser, Durchlaufträger, Halt des Fussauflagers
function beamStage(model, h, anchors, opts) {
  const { gammaG, foot, depth, last } = opts;
  const search = searchDepths(model, depth);
  let found = null;
  // Überschuss des Erdwiderstands (durch 1.5) über den Druck von hinten
  const surplus = (p, D) => splitSigns(addLoads([{ segs: p.passive, f: 1 / PASSIVE_FACTOR }, { segs: p.active, f: -gammaG }, { segs: p.water, f: -gammaG }], h, D));
  for (const D of search.list) {
    const p = pressures(model, h, D, last);
    if (!p.ok) return found || { errors: p.errors };
    const net = surplus(p, D);
    const zeros = foot === 'sole' ? [h] : zeroDepths(net);
    for (const zFoot of zeros) {
      const result = beamResult(h, anchors, zFoot, p, net, opts);
      const D0 = foot === 'sole' ? firstBalance(net, -Math.max(0, result.B)) : turningDepth(net, zFoot, result.B);
      if (Number.isNaN(D0)) continue;
      // skipped: höherer Lastnullpunkt in einer festen Lage, die zu dünn ist, um die Wand zu halten
      found = { ...result, D0, Dreq: null, support: null, toe: null, atToe: false, weak: null, skipped: zFoot > zeros[0] + EPS ? zeros[0] : null };
      if (D0 === null) break; // tiefer suchen
      found.Dreq = foot === 'sole' ? D0 : h + TOE_FACTOR * (D0 - h);
      found.support = footSupport(p, zFoot, D0, result.B, gammaG);
      // Nur beim Lastnullpunkt: In der Sohle ist der Fuss frei aufgelagert, ein Einspannmoment gibt es dort nicht
      found.toe = foot === 'sole' ? null : toeMoment(net, zFoot, D0, result.B);
      if (found.toe && -found.toe.M > Math.abs(found.M) + 1e-9) {
        found.M = found.toe.M;
        found.Mz = found.toe.z;
        found.atToe = true;
      }
      // Wird der Boden bis 1 m unter der nötigen Tiefe wieder zu weich, hängt das Ergebnis an der Dicke der festen Lage:
      // Hinweis spAnchorThin. Bewusst kein Wechsel zum tieferen Lastnullpunkt – mit ihm drückt die feste Lage die Wand
      // zurück, und Kräfte und Tiefe können kleiner werden (Prüfung 24.12.2026). Geprüft wird bis zu einer Tiefe aus dem
      // Ergebnis, nicht bis zum eingegebenen T
      const Dc = Math.min(search.limit, found.Dreq + FIRM_COVER);
      const pc = Dc > h + EPS ? pressures(model, h, Dc, last) : { ok: false };
      if (pc.ok) found.weak = weakDepth(surplus(pc, Dc), foot === 'sole' ? found.Dreq : zFoot);
      return found;
    }
  }
  if (found) found.short = search.short;
  return found || { errors: [search.short ? { code: 'spAnchorNoSupport', params: { short: true } } : { code: 'spAnchorNoZero', params: { h } }] };
}

// Lastfigur des umgelagerten Erddrucks: total = Kraft [kN/m] über 0 … h, zs = Tiefen der gesetzten Anker
export function loadFigure(figure, total, h, zs) {
  if (figure !== 'trap') return { e: total / h, segs: [{ z0: 0, z1: h, p0: total / h, p1: total / h }] };
  const up = (2 * zs[0]) / 3;
  const low = (2 * (h - zs[zs.length - 1])) / 3;
  const e = total / (h - up / 2 - low / 2);
  const segs = [];
  if (up > EPS) segs.push({ z0: 0, z1: up, p0: 0, p1: e });
  if (h - low - up > EPS) segs.push({ z0: up, z1: h - low, p0: e, p1: e });
  if (low > EPS) segs.push({ z0: h - low, z1: h, p0: e, p1: 0 });
  return { e, segs, up, low };
}

// Welche Lagen tragen (jede kann nur ziehen), mindestens least; solve(Lagen) rechnet den Träger. Der Reihe nach fällt die mit dem
// grössten Druck aus. Bei Lagen sehr nahe beieinander kann so eine zu viel wegfallen: Sie bekäme wieder Zug, wenn man sie
// dazunimmt (Prüfung 25.12.2026). Dann zählt die Auswahl, in der alle tragenden ziehen und keine weggelassene ziehen würde
function carrying(anchors, least, solve) {
  const pulls = (beam, list) => list.every((_, i) => beam.reactions[i] >= -1e-6);
  const complete = (list) => anchors.every((a) => {
    if (list.includes(a)) return true;
    const more = anchors.filter((b) => b === a || list.includes(b));
    return solve(more).reactions[more.indexOf(a)] <= 1e-6;
  });
  let set = anchors.slice();
  let beam = solve(set);
  while (set.length > least && !pulls(beam, set)) {
    const i = beam.reactions.indexOf(Math.min(...beam.reactions.slice(0, set.length)));
    set = set.filter((_, k) => k !== i);
    beam = solve(set);
  }
  if (set.length === anchors.length || (pulls(beam, set) && complete(set))) return { set, beam };
  for (let bits = (1 << anchors.length) - 2; bits > 0; bits--) {
    const list = anchors.filter((_, i) => bits & (1 << i));
    if (list.length < least) continue;
    const own = solve(list);
    if (pulls(own, list) && complete(list)) return { set: list, beam: own };
  }
  return { set, beam }; // keine Auswahl geht: Die Wand kippt (freeStage) oder der einzige Anker müsste drücken
}

function beamResult(h, anchors, zFoot, p, net, { gammaG, factor, figure, foot }) {
  const free = foot === 'none'; // kein Fussauflager: Es tragen nur die Lagen, mindestens zwei
  const toe = free ? [] : [zFoot];
  const E = loadForce(clipLoads(p.active, 0, h));
  const W = loadForce(clipLoads(p.water, 0, h));
  const { e, segs: soil, up = 0, low = 0 } = loadFigure(figure, gammaG * factor * E, h, anchors.map((a) => a.z));
  const items = [{ segs: soil }, { segs: clipLoads(p.water, 0, h), f: gammaG }];
  if (zFoot > h + EPS) items.push({ segs: clipLoads(net, h, zFoot, false), f: -1 });
  const loads = addLoads(items, 0, zFoot);
  // Ein Anker kann nur ziehen: Bekommt einer rechnerisch Druck, trägt er in diesem Zustand nicht mit
  const { set, beam } = carrying(anchors, free ? 2 : 1, (list) => solveBeam([...list.map((a) => a.z), ...toe], loads));
  const slack = anchors.filter((a) => !set.includes(a)).map((a) => a.nr);
  // Kraft des ausgefallenen Ankers, wenn alle mittrügen (negativ = Druck): für den Lösungsweg, nur bei einem einzigen
  const push = slack.length === 1 ? solveBeam([...anchors.map((a) => a.z), ...toe], loads).reactions[anchors.findIndex((a) => a.nr === slack[0])] : null;
  return {
    push,
    free, figure, h, E, W, e, up, low, w: gammaG * p.w, soil, loads, beam, pressures: p,
    anchors: anchors.map((a) => {
      const i = set.findIndex((b) => b.nr === a.nr);
      return { ...a, A: i < 0 ? 0 : beam.reactions[i], M: i < 0 ? beam.moment(a.z) : beam.M[i], slack: i < 0 };
    }),
    zFoot, u: zFoot - h, B: free ? null : beam.reactions[beam.reactions.length - 1], zLoad: h - loadMoment(loads, h) / loadForce(loads), slack,
    M: beam.max.M, Mz: beam.max.z,
    sumLoad: loadForce(loads), sumReact: beam.reactions.reduce((sum, value) => sum + value, 0),
  };
}

// Momentenlinie [[z, M], …] zum Zeichnen: alle Knicke, Extremstellen und Zwischenpunkte
export function momentLine(stage, count = 60) {
  const line = [];
  if (!stage) return line;
  const end = stage.kind === 'cantilever' ? (stage.zTurn ?? stage.Mz) : stage.toe ? stage.D0 : stage.zFoot;
  const value = stage.kind === 'cantilever' ? (z) => -loadMoment(stage.net, z)
    : (z) => (stage.toe && z > stage.zFoot ? stage.toe.moment(z) : stage.beam.moment(z));
  const zs = new Set([0, end, stage.Mz]);
  for (let i = 1; i < count; i++) zs.add((end * i) / count);
  if (stage.beam) {
    stage.beam.supports.forEach((z) => zs.add(z));
    stage.beam.spans.forEach((s) => zs.add(s.zMax));
    if (stage.toe) zs.add(stage.toe.z);
  }
  for (const z of [...zs].filter((v) => finite(v) && v >= 0 && v <= end + EPS).sort((a, b) => a - b)) line.push([z, value(z)]);
  return line;
}

// ---------- Einstieg ----------

// Prüft die Ankerlagen: aufsteigend, mindestens 0.3 m auseinander, über der Sohle
export const MIN_SPACING = ANCHOR_SPACING;
export function anchorErrors(anchors, H) {
  const errors = [];
  if (!Array.isArray(anchors) || !anchors.length || anchors.length > MAX_ANCHORS) return [{ code: 'spAnchorCount', params: { max: MAX_ANCHORS } }];
  anchors.forEach((z, i) => {
    if (!finite(z) || z < 0) errors.push({ code: 'spAnchorInvalid', params: { nr: i + 1 } });
    else if (z > H - MIN_SPACING + EPS) errors.push({ code: 'spAnchorBelowBase', params: { nr: i + 1, z, H, min: MIN_SPACING } });
    else if (i > 0 && finite(anchors[i - 1]) && z < anchors[i - 1] + MIN_SPACING - EPS) errors.push({ code: 'spAnchorOrder', params: { nr: i + 1, z, above: anchors[i - 1], min: MIN_SPACING } });
  });
  return errors;
}

// Rechnet alle Bauzustände. Setzt gültige Grundeingaben voraus (sheet-pile.js prüft H, T, GWS, Schichten).
// stages: je Bauzustand (nr) und Lastfigur (figure 'rect' | 'trap', beim Voraushub null) ein Eintrag; finals: die des Aushubs
// bis zur Sohle, final der erste davon. Rückgabe: { ok, errors, warnings, anchors: [z], overdig, factor, foot, figure,
//   stages, finals, final, table: [{ nr, h, kind, A: [], B, M (Betrag), field, Mz, D }], maxA: [{ nr, z, A, stage }], A (grösste), Anr, M (Betrag), Msigned, Mz, Mstage, Treq,
//   TreqStage, support }; stage in maxA sowie Mstage und TreqStage sind Einträge aus stages
// compare: rechnet dazu mit dem anderen Fussauflager, ohne Fussauflager mit dem Lastnullpunkt (other: { foot, u, A, Anr, M, Treq }), weil diese Annahme stark zählt
export function computeAnchoredWall(model, { compare = true } = {}) {
  const sp = model.sheetPile || {};
  const H = model.H;
  const depth = H + model.T;
  const gammaG = finite(sp.gammaG) && sp.gammaG > 0 ? sp.gammaG : 1;
  const factor = finite(sp.loadFactor) ? sp.loadFactor : LOAD_FACTOR;
  const overdig = finite(sp.overdig) ? sp.overdig : OVERDIG;
  const foot = SHEET_FEET.includes(sp.foot) ? sp.foot : 'zero';
  const figure = SHEET_FIGURES.includes(sp.loadFigure) ? sp.loadFigure : 'both';
  const out = {
    ok: false, errors: [], warnings: [], anchors: Array.isArray(sp.anchors) ? sp.anchors.slice() : [], overdig, factor, foot, figure, gammaG, pSole: finite(model.pSole) ? model.pSole : 0,
    stages: [], finals: [], final: null, table: [], maxA: [], A: null, Anr: null, M: null, Msigned: null, Mz: null, Mstage: null, Treq: null, TreqStage: null, support: null, other: null,
  };
  const err = (code, params = {}) => out.errors.push({ code, params });
  const warn = (code, params = {}) => out.warnings.push({ code, params });
  out.errors.push(...anchorErrors(out.anchors, H));
  const layers = [...activeLayers(model), ...(foot === 'none' ? [] : passiveLayers(model))];
  if (foot === 'none' && out.anchors.length === 1) err('spAnchorFree');
  if (out.errors.length) return out;

  const free = foot === 'none'; // nur der Endzustand
  const all = out.anchors.map((z, i) => ({ nr: i + 1, z }));
  const n = all.length;
  const opts = { gammaG, foot, factor, depth };
  for (let k = free ? n : 0; k <= n; k++) {
    const h = k === n ? H : Math.min(H, all[k].z + overdig);
    if (k === 0 && h <= EPS) continue; // Abstützung am Kopf, kein Voraushub
    for (const fig of k === 0 ? [null] : figure === 'both' ? ['rect', 'trap'] : [figure]) {
      const stage = k === 0 ? cantileverStage(model, h, gammaG, depth) : (free ? freeStage : beamStage)(model, h, all.slice(0, k), { ...opts, figure: fig, last: k === n });
      if (stage.errors) {
        for (const item of stage.errors) if (!out.errors.some((e) => e.code === item.code)) out.errors.push(item);
        return out;
      }
      out.stages.push({ nr: k, kind: k === 0 ? 'cantilever' : 'beam', last: k === n, figure: fig, ...stage });
    }
  }
  out.finals = out.stages.filter((stage) => stage.last);
  [out.final] = out.finals;
  // Kohäsion ohne Mindesterddruck kann den Erddruck rechnerisch auf null bringen: keine Bemessung daraus
  if (out.final.E <= 1e-6) {
    err('spAnchorNoPressure');
    return out;
  }

  // Je Bauzustand die grösseren Werte aus beiden Lastfiguren (Tabelle der Ergebniskarte und des Lösungswegs)
  for (const nr of new Set(out.stages.map((stage) => stage.nr))) {
    const same = out.stages.filter((stage) => stage.nr === nr);
    const beam = same[0].kind === 'beam';
    const M = same.reduce((a, b) => (Math.abs(b.M) > Math.abs(a.M) + 1e-9 ? b : a));
    out.table.push({
      nr, h: same[0].h, last: same[0].last, kind: same[0].kind, M: Math.abs(M.M), Mz: M.Mz, field: M.M > 0,
      A: beam ? same[0].anchors.map((a, i) => Math.max(...same.map((stage) => stage.anchors[i].A))) : [],
      B: beam && !free ? Math.max(...same.map((stage) => stage.B)) : null,
      D: same.some((stage) => stage.Dreq === null) ? null : Math.max(...same.map((stage) => stage.Dreq)),
    });
  }

  // Hüllwerte
  out.maxA = all.map(({ nr, z }) => {
    let best = null;
    for (const stage of out.stages) {
      const a = stage.kind === 'beam' ? stage.anchors.find((item) => item.nr === nr) : null;
      if (a && (!best || a.A > best.A + 1e-9)) best = { nr, z, A: a.A, stage };
    }
    return best;
  });
  const top = out.maxA.reduce((a, b) => (b.A > a.A + 1e-9 ? b : a));
  out.A = top.A;
  out.Anr = top.nr;
  const big = out.stages.reduce((a, b) => (Math.abs(b.M) > Math.abs(a.M) + 1e-9 ? b : a));
  out.M = Math.abs(big.M);
  out.Msigned = big.M;
  out.Mz = big.Mz;
  out.Mstage = big;
  // Einbindetiefe: jeder Zustand braucht seinen Halt im Boden, massgebend ist der tiefste
  const unknown = out.stages.find((stage) => stage.Dreq === null);
  if (unknown) {
    out.TreqStage = unknown;
    err('spAnchorNoSupport', { short: Boolean(unknown.short), stage: unknown.nr, water: finite(model.gws), depth: depth - H + DEPTH_STEPS[DEPTH_STEPS.length - 1] });
  } else {
    const deep = out.stages.reduce((a, b) => (b.Dreq > a.Dreq + 1e-9 ? b : a));
    out.Treq = Math.max(0, deep.Dreq - H);
    out.TreqStage = deep;
    out.support = deep.support || null;
  }

  if (free) warn('spAnchorFreeOnly', { water: finite(model.gws) && model.gws < H - EPS });
  // je Bauzustand höchstens eine Meldung, auch wenn beide Lastfiguren sie auslösen
  const once = (list) => [...new Set(list)].sort((a, b) => a - b);
  const slack = out.stages.filter((stage) => stage.slack && stage.slack.length);
  if (slack.length) {
    const nr = once(slack.flatMap((stage) => stage.slack));
    // je Anker seine Zustände: Nicht jeder fällt in jedem dieser Zustände aus (Rechenprüfung 26.12.2026)
    const each = nr.map((a) => ({ nr: a, stages: once(slack.filter((stage) => stage.slack.includes(a)).map((stage) => stage.nr)) }));
    warn('spAnchorSlack', { nr, stages: once(slack.map((stage) => stage.nr)), free, each });
  }
  const pull = out.stages.filter((stage) => stage.kind === 'beam' && !free && stage.B < -1e-6);
  if (pull.length) warn('spAnchorFootPull', { stages: once(pull.map((stage) => stage.nr)) });
  // Kohäsion wirkt nur dort, wo sie liegt: hinter der Wand auf den Druck, vor der Wand auf den Widerstand; ohne Einfluss keine Meldung
  const behindC = out.stages.some((stage) => cohesionActs(stage, 'active', H));
  const frontC = !free && out.stages.some((stage) => cohesionActs(stage, 'passive', H));
  // über φ = 40° schaltet erst die Kohäsion den Mindesterddruck ein, und der ist dort grösser: Die Tiefe wird dann nicht kleiner
  const dense = model.minPressure && activeLayers(model).some((layer) => layer.c > 0 && layer.phi > 40);
  // ab φ = 40° ist der Mindesterddruck nicht kleiner als der Druck ohne Kohäsion: raised, wenn sie hinter der Wand nur dort wirkt,
  // mixed, wenn sie auch in weicheren Schichten wirkt
  const acts = (which) => model.minPressure && out.stages.some((stage) => cohesionActs(stage, 'active', H, which));
  const [high, low] = [acts((phi) => phi >= 40), acts((phi) => phi < 40)];
  // ohne Mindesterddruck kann die Kohäsion fast den ganzen Erddruck tragen: dann sagt der Hinweis das, mit beiden Kräften
  const bare = behindC && !model.minPressure ? pressures({ ...model, layers: model.layers.map((layer) => ({ ...layer, c: 0 })) }, H, H, true) : null;
  const E0 = bare && bare.ok ? loadForce(clipLoads(bare.active, 0, H)) : null;
  const little = E0 !== null && out.final.E < LITTLE_E * E0 - EPS ? { E: out.final.E, E0 } : null;
  if (behindC || frontC) warn('spAnchorCohesion', { free, behind: behindC, front: frontC, raised: high && !low, mixed: high && low, ...(little ? { little } : {}), less: frontC && !dense && out.TreqStage !== null && cohesionActs(out.TreqStage, 'passive', H) });
  const dig = out.stages[0].kind === 'cantilever' ? out.stages[0].h : 0;
  if (dig > DIG_MAX + EPS) warn('spAnchorDigHigh', { h: dig, max: DIG_MAX });
  const own = passiveLayers(model);
  const below = own.length ? softest(model, own, H, H, 1.5 * H, EPS) : softest(model, activeLayers(model), 0, H, 1.5 * H, EPS);
  const behind = softest(model, activeLayers(model), 0, 0, H, 1);
  const softer = softerBelow(model);
  if (below < SOFT_PHI) warn('spAnchorSoft', { phi: below, ...(softer ? { softer: true } : {}) });
  else if (behind < SOFT_PHI) warn('spAnchorSoft', { phi: behind, behind: true });
  else if (softer) warn('spAnchorSofter', { ...softer, n });
  if (n === 1) warn('spAnchorOne', { H });
  if (below >= SOFT_PHI && out.Treq > H) warn('spAnchorDeepToe', { T: out.Treq, H, more: n < MAX_ANCHORS, water: finite(model.gws) && model.gws < H });
  const thin = out.stages.filter((stage) => finite(stage.weak));
  if (thin.length) warn('spAnchorThin', { z: once(thin.map((stage) => stage.weak)), stages: once(thin.map((stage) => stage.nr)) });
  const skipped = out.stages.filter((stage) => finite(stage.skipped));
  if (skipped.length) warn('spAnchorSkip', { z: Math.max(...skipped.map((stage) => stage.zFoot)), stages: once(skipped.map((stage) => stage.nr)) });
  if (H > 10 + EPS || n > 3) warn('spAnchorLarge', { H, n });
  if (compare) {
    const other = computeAnchoredWall({ ...model, sheetPile: { ...sp, foot: foot === 'zero' ? 'sole' : 'zero' } }, { compare: false });
    // Auflager in der Sohle gewählt: deutlich grössere Werte nicht nur zum Vergleich zeigen. Die Einbindetiefe folgt dort nur aus
    // den Kräften (FHWA GEC 4) und ist fast immer kleiner als mit dem Momentengleichgewicht (Prüfrunde 24.12.2026: 3.09 statt 4.46 m)
    const more = (a, b) => finite(a) && finite(b) && a > 1.15 * b;
    if (foot === 'sole' && finite(other.M) && (more(other.M, out.M) || more(other.A, out.A) || more(other.Treq, out.Treq))) warn('spAnchorSole', { A: other.A, M: other.M, T: other.Treq, Tsole: out.Treq });
    if (finite(other.A) && finite(other.M)) out.other = { foot: other.foot, u: Math.max(...other.finals.map((stage) => stage.u)), A: other.A, Anr: other.Anr, M: other.M, Treq: other.Treq, all: other.maxA.map((a) => a.A), by: other.TreqStage ? other.TreqStage.kind : null };
  }
  out.ok = out.errors.length === 0;
  return out;
}
