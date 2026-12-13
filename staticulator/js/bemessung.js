// Bemessung: Stützen (Knicken) und Träger (Biegung, Querkraft, Durchbiegung) in Stahl und Holz.
// Stahl nach SIA 263 (gamma_M1 = 1.05, Knickspannungskurven a0–d nach SIA 263 Figur 7, Querschnittsklasse 4 mit
// der wirksamen Fläche nach EN 1993-1-5 – shared/steel-sections.js und shared/steel-buckling.js, gleich in BeamSmith
// Web), Holz nach SIA 265 mit den Werten aus shared/timber-values.js. Keine Werte aus Tabellenwerken (C4, C5, HBT).
// Einheiten in den Ergebnissen: kN, kNm, m, mm, cm, N/mm².
// Der Trägernachweis (Querschnitt, Querdruck, Spannweite) liegt in shared/beam-check.js, der Stützennachweis
// (Knicken Stahl und Holz) in shared/column-check.js – beide gleich in BeamSmith Web.
import {
  steelShearArea as sharedShearArea, steelBeam as sharedSteelBeam, timberBeam, timberBearing, maxSpan, TIMBER_EXPOSURE,
} from '../shared/beam-check.js';
import {
  steelGeometry as sharedGeometry, columnCurve, curveReason as sharedCurveReason, steelChi as sharedChi, steelEffective as sharedEffective,
  steelColumnAxis, steelColumn as sharedSteelColumn, kcTableRow as sharedKcTableRow, kcValue, timberSection as sharedTimberSection,
  timberColumnAxis, timberColumn as sharedTimberColumn, CURVE_ALPHA as SHARED_ALPHA, EULER_TEXT,
  steelTension as sharedSteelTension, timberTension as sharedTimberTension,
} from '../shared/column-check.js';
import { timberAppValues } from '../shared/timber-values.js';
import { STEEL_GRADES as SHARED_GRADES, flatRecord, FLAT_HEIGHTS } from '../shared/steel-sections.js';
// Sprache: Texte der Tabellen hier (Modulebene) bleiben deutsch und sind nur markiert; angezeigt werden sie mit t()
// (design-ui.js)
import { t_ } from '../shared/i18n.js';

export const E_STEEL = 210000; // N/mm²
export const GAMMA_M1 = 1.05;

// Stahlsorten wie BeamSmith Web (shared/steel-sections.js): S235, S275, S355, S420, S450 (f_y = 440), S460
export const STEEL_GRADES = SHARED_GRADES;

export const CURVE_ALPHA = SHARED_ALPHA;

// Eulerfälle: Knicklänge L_K = beta · L (Text wie im Lösungsweg, shared/column-check.js); Reihenfolge 1–4 wie die
// Tabelle der Eulerfälle und wie BeamSmith Web. short und text deutsch (nur markiert), Anzeige mit t()
export const EULER_CASES = [
  { id: 1, beta: 2, short: t_('eingespannt – frei'), text: EULER_TEXT[1] },
  { id: 2, beta: 1, short: t_('gelenkig – gelenkig'), text: EULER_TEXT[2] },
  { id: 3, beta: 0.7, short: t_('eingespannt – gelenkig'), text: EULER_TEXT[3] },
  { id: 4, beta: 0.5, short: t_('eingespannt – eingespannt'), text: EULER_TEXT[4] },
];

// text: Name in der Auswahl (deutsch, nur markiert; Anzeige mit t()); IPE, HEB … bleiben
export const STEEL_FAMILIES = [
  { id: 'IPE', text: 'IPE' },
  { id: 'HEA', text: 'HEA' },
  { id: 'HEB', text: 'HEB' },
  { id: 'HEM', text: 'HEM' },
  { id: 'UPE', text: 'UPE' },
  { id: 'UPN', text: 'UPN' },
  { id: 'RRW', text: t_('RRW (warmgefertigt)') },
  { id: 'RRK', text: t_('RRK (kaltgefertigt)') },
  // nur für Träger: Vollquerschnitt b × h mit freien Massen (flatProfiles)
  { id: 'FL', text: t_('Flachstahl / Blech (b × h frei)'), beamOnly: true },
];

// Flachstahl, Blech: Profile b × h in den Einheiten der Profiltabelle (cm) für die Höhen der automatischen Wahl
// (shared/steel-sections.js FLAT_HEIGHTS) und die eingegebene Höhe, leichteste zuerst. Erzeugnisdicken über 80 mm
// (beide Masse über 80 mm) fallen weg: Für sie nennt EN 1993-1-1 Tab. 3.1 kein f_y.
export function flatProfiles(b, h = null) {
  if (!(b > 0)) return [];
  const heights = FLAT_HEIGHTS.filter((x) => Math.min(b, x) <= 80);
  if (h > 0 && !heights.some((x) => Math.abs(x - h) < 1e-9)) heights.push(h);
  return heights.sort((x, y) => x - y).map((x) => flatRecord(b, x, 'cm'));
}

// Stütze: Rechnung in shared/column-check.js (gleich in BeamSmith Web); hier nur die Stahlsorte → f_y und die Namen,
// mit denen die App und ihre Tests rechnen. Geometrie, Knickspannungskurve nach SIA 263 Figur 7, Begründung der Kurve,
// χ_K (Φ-Formel), Querschnittsklasse und wirksame Fläche (EN 1993-1-5, bei f_y):
export const steelGeometry = sharedGeometry;
export const bucklingCurve = (profile, axis) => columnCurve(profile, axis);
export const curveReason = sharedCurveReason;
export const steelChi = sharedChi;
export const steelEffective = sharedEffective;

// Knickwiderstand um eine Achse (Lk in m, fy in N/mm², Profilwerte in cm): λ_K = L_K / i, λ̄_K = λ_K / λ_E · √(A_eff / A),
// χ_K genau (gezeigt auf drei Stellen), N_K,Rd = χ_K · A_eff · f_y / γ_M1
export const steelAxis = (profile, fy, Lk, axis, eff = steelEffective(profile, fy)) => steelColumnAxis(profile, fy, Lk, axis, eff);

// Stahlstütze: beide Achsen, massgebend ist der kleinere Widerstand. Alles aus eigener Rechnung (keine Tabelle).
export function steelColumn({ profile, grade, LkY, LkZ, Nd }) {
  return sharedSteelColumn({ profile, fy: STEEL_GRADES[grade], grade, LkY, LkZ, Nd });
}

export function familyProfiles(profiles, family) {
  return profiles.filter((p) => p.f === family).slice().sort((a, b) => a.g - b.g || a.A - b.A);
}

// Leichtestes Profil der Reihe, das den Nachweis erfüllt (null, wenn keines reicht).
export function findSteelColumn(profiles, options) {
  for (const profile of familyProfiles(profiles, options.family)) {
    const result = steelColumn({ ...options, profile });
    if (result.ok) return result;
  }
  return null;
}

// ---------- Holz ----------
// Bemessungswerte nach SIA 265 für η_w = 1, N/mm², aus shared/timber-values.js (gleich in BeamSmith Web):
// f_m,d, f_c,0,d, f_t,0,d = f_k / γ_M nach EN 338:2016 / EN 14080:2013 (γ_M 1.7 Vollholz, 1.5 BSH), auf 0.1 N/mm² wie
// im Skript 2.4; f_v,d und f_c,90,d („generell“) als Festwerte SIA 265, wie Skript 2.4; E = E_0,mean.
// lambda0: Bezugsschlankheit für lambda_rel = lambda / lambda0 (Unterricht und BeamSmith: 57 Vollholz, 60 BSH).
// text deutsch (Untertitel der Schritte in shared/beam-steps.js und column-steps.js, dort übersetzt; Auswahl in
// design-ui.js mit t()), nur markiert – wie shared/beam-check.js
const TIMBER_TEXT = {
  C16: t_('C16 (Vollholz)'), C24: t_('C24 (Vollholz)'), C30: t_('C30 (Vollholz)'), D30: t_('D30 (Laubholz)'),
  GL20h: t_('GL20h (Brettschichtholz)'), GL24c: t_('GL24c (Brettschichtholz)'), GL24h: t_('GL24h (Brettschichtholz)'), GL28c: t_('GL28c (Brettschichtholz)'),
  GL28h: t_('GL28h (Brettschichtholz)'), GL32c: t_('GL32c (Brettschichtholz)'), GL32h: t_('GL32h (Brettschichtholz)'),
};
export const TIMBER = Object.fromEntries(Object.entries(TIMBER_TEXT).map(([id, text]) => {
  const v = timberAppValues(id);
  return [id, { text, glulam: v.glulam, fmd: v.fmd, fc0d: v.fc0d, fvd: v.fvd, fc90d: v.fc90d, E: v.E, lambda0: v.lambda0, ft0d: v.ft0d }];
}));

// Feuchteklassen nach SIA 265 (Abminderung eta_w der Festigkeiten): shared/beam-check.js, gleich in BeamSmith Web
export { TIMBER_EXPOSURE };

// k_c wie im Unterricht aus der Tabelle HBT S. 52 abgelesen (λ_rel auf die Tabellenzeile, Schritt 0.02) oder exakt
// nach SIA 265; Querschnitt Rechteck oder Rundholz; Knickwiderstand um eine Achse (k_c genau, gezeigt auf drei Stellen):
// shared/column-check.js, gleich in BeamSmith Web
export const kcTableRow = sharedKcTableRow;
export const timberKc = kcValue;
export const timberSection = sharedTimberSection;
export const timberAxis = (material, section, Lk, axis, etaW, table = false) => timberColumnAxis(material, section, Lk, axis, etaW, table);

// ---------- Zugstab (Hänger) ----------
// Rechnung gemeinsam mit BeamSmith Web (shared/column-check.js): N_t,Rd = A · f_y / γ_M1 (Stahl) bzw.
// f_t,0,d · η_w · A (Holz), im Bruttoquerschnitt. Ein gezogener Stab knickt nicht; die Länge spielt keine Rolle.
export function steelTension({ profile, grade, Nd }) {
  return sharedSteelTension({ profile, grade, fy: STEEL_GRADES[grade], Nd });
}

export const timberTension = sharedTimberTension;

// Holzstütze: beide Achsen, massgebend der kleinere Widerstand (shared/column-check.js)
export const timberColumn = sharedTimberColumn;

// ---------- Träger ----------

// Biegelinie eines geraden Trägers aus der Momentenlinie: EI·w'' = −M (w nach unten positiv).
// forces: Ergebnis von internalForces, supportsX: x der beiden Lager (m), EI in kNm².
// Liefert die grösste Durchbiegung (m, nach unten positiv) und ihre Stelle, genau statt abgetastet: M ist je Abschnitt
// (zwischen Lasten und Lagern) ein Polynom bis 3. Grades, w also bis 5. Grades. Die Integrale stehen geschlossen da,
// die Extremwerte liegen an einer Nullstelle von w′ im Abschnitt (auf 10⁻¹² m) oder an einer Abschnittsgrenze – wie im
// Rechenkern von BeamSmith Web, darum zeigen beide Apps denselben Ort und dieselbe Durchbiegung.
// w ist umgekehrt proportional zu EI: Die Form wird je Momentenlinie und Lager einmal mit EI = 1 gerechnet.
const shapes = new WeakMap(); // forces → Map(Lager → Form mit EI = 1)

export function deflection(forces, supportsX, EI) {
  if (!forces || !forces.ok || !(EI > 0) || supportsX.length < 2) return null;
  let byForces = shapes.get(forces);
  if (!byForces) {
    byForces = new Map();
    shapes.set(forces, byForces);
  }
  const key = supportsX.join('|');
  if (!byForces.has(key)) byForces.set(key, deflectionShape(forces, supportsX));
  const shape = byForces.get(key);
  if (!shape) return null;
  const at = (p) => ({ w: p.w / EI, x: p.x });
  return {
    max: at(shape.max),
    maxUp: at(shape.maxUp),
    span: shape.span,
    cantilevers: shape.cantilevers.map((c) => ({ ...c, w: c.w / EI })),
    points: shape.points.map(([x, w]) => [x, w / EI]),
  };
}

// Biegelinie mit EI = 1 (siehe deflection)
function deflectionShape(forces, supportsX) {
  const segs = forces.segments.filter((s) => s.b - s.a > 1e-12);
  if (!segs.length) return null;
  const xmin = segs[0].a;
  const xmax = segs[segs.length - 1].b;
  if (!(xmax - xmin > 0)) return null;
  // M(t) = m0 + v0·t + q·t²/2 + k·t³/6 im Abschnitt (t ab Abschnittsanfang); ∫ M dt und ∫ t·M dt von 0 bis t
  const I0 = (s, t) => s.m0 * t + (s.v0 * t * t) / 2 + (s.q * t ** 3) / 6 + ((s.k || 0) * t ** 4) / 24;
  const I1 = (s, t) => (s.m0 * t * t) / 2 + (s.v0 * t ** 3) / 3 + (s.q * t ** 4) / 8 + ((s.k || 0) * t ** 5) / 30;
  // bis zum Abschnittsanfang: K0 = ∫ κ dx, K1 = ∫ x·κ dx mit κ = −M (EI = 1)
  let K0 = 0;
  let K1 = 0;
  const cum = segs.map((s) => {
    const c = { s, K0, K1 };
    const L = s.b - s.a;
    K0 -= I0(s, L);
    K1 -= s.a * I0(s, L) + I1(s, L);
    return c;
  });
  // Neigung θ = K0(x) und Durchbiegung w = x·K0(x) − K1(x), Startwerte 0 am linken Ende
  const raw = (x) => {
    let c = cum[0];
    for (const e of cum) if (x >= e.s.a - 1e-12) c = e;
    const t = Math.min(Math.max(x - c.s.a, 0), c.s.b - c.s.a);
    const k0 = c.K0 - I0(c.s, t);
    const k1 = c.K1 - (c.s.a * I0(c.s, t) + I1(c.s, t));
    return { theta: k0, w: x * k0 - k1 };
  };
  // Starrkörperanteil a + b·x so wählen, dass w an beiden Lagern null ist
  const [xa, xb] = supportsX;
  if (Math.abs(xb - xa) < 1e-9) return null;
  const wa = raw(xa).w;
  const slopeFix = (raw(xb).w - wa) / (xb - xa);
  const w = (x) => raw(x).w - wa - slopeFix * (x - xa);
  const dw = (x) => raw(x).theta - slopeFix;
  // Stellen, an denen w ein Extremum haben kann: Abschnittsgrenzen und Nullstellen von w′ (Vorzeichenwechsel, je
  // Abschnitt 32 Teile, dann Bisektion; w′ ist dort ein Polynom höchstens 4. Grades)
  const stations = (lo, hi) => {
    const xs = [];
    for (const s of segs) if (s.a > lo + 1e-12 && s.a < hi - 1e-12) xs.push(s.a);
    for (const s of segs) {
      const a = Math.max(s.a, lo);
      const b = Math.min(s.b, hi);
      if (b - a <= 1e-12) continue;
      const n = 32;
      let x0 = a;
      let d0 = dw(a);
      for (let i = 1; i <= n; i++) {
        const x1 = a + ((b - a) * i) / n;
        const d1 = dw(x1);
        if (d1 === 0) {
          // Nullstelle genau auf dem Teilungspunkt (z. B. Feldmitte bei symmetrischer Last)
          if (x1 > lo + 1e-12 && x1 < hi - 1e-12) xs.push(x1);
        } else if (d0 !== 0 && d0 * d1 < 0) {
          let l = x0;
          let r = x1;
          let dl = d0;
          for (let j = 0; j < 80 && r - l > 1e-12; j++) {
            const m = (l + r) / 2;
            const dm = dw(m);
            if (dl * dm <= 0) r = m;
            else { l = m; dl = dm; }
          }
          const root = (l + r) / 2;
          if (root > lo + 1e-12 && root < hi - 1e-12) xs.push(root);
        }
        x0 = x1;
        d0 = d1;
      }
    }
    return xs.sort((p, q) => p - q);
  };
  const left = Math.min(xa, xb);
  const right = Math.max(xa, xb);
  // Feld: nur zwischen den Lagern suchen, nach unten (best) und nach oben (bestUp); Kragarme unten getrennt
  let best = { w: 0, x: left };
  let bestUp = { w: 0, x: left };
  for (const x of stations(left, right)) {
    const value = w(x);
    if (value > best.w) best = { w: value, x };
    if (value < bestUp.w) bestUp = { w: value, x };
  }
  // Kragarme getrennt ausweisen: grösster Betrag über den ganzen Kragarm (meist am Ende; bei gleichem Betrag gilt
  // das Ende). Gesucht wird vom freien Ende zum Lager hin.
  const cantilever = (tip, xs) => {
    let top = { w: w(tip), x: tip };
    for (const x of xs) {
      const value = w(x);
      if (Math.abs(value) > Math.abs(top.w) + 1e-15) top = { w: value, x };
    }
    return top;
  };
  const cantilevers = [];
  if (left - xmin > 1e-6) {
    const top = cantilever(xmin, stations(xmin, left));
    cantilevers.push({ side: 'links', length: left - xmin, w: top.w, x: top.x });
  }
  if (xmax - right > 1e-6) {
    const top = cantilever(xmax, stations(right, xmax).reverse());
    cantilevers.push({ side: 'rechts', length: xmax - right, w: top.w, x: top.x });
  }
  // Biegelinie für die Grafik: 201 Punkte [x, w] (w nach unten positiv)
  const points = [];
  for (let k = 0; k <= 200; k++) {
    const x = xmin + ((xmax - xmin) * k) / 200;
    points.push([x, w(x)]);
  }
  return { max: best, maxUp: bestUp, span: right - left, cantilevers, points };
}

// Stahlträger: Biegewiderstand mit W_pl (plastisch) oder W_el (elastisch), Querkraft über die Schubfläche.
// Die Rechnung steht in shared/beam-check.js (gleich in BeamSmith Web); hier nur die Stahlsorte → f_y.
export const steelShearArea = (profile) => sharedShearArea(profile);

export function steelBeam({ profile, grade, Md, Vd, plastic = true }) {
  return sharedSteelBeam({ profile, grade, fy: STEEL_GRADES[grade], Md, Vd, plastic });
}

export function findSteelBeam(profiles, options, extraCheck) {
  for (const profile of familyProfiles(profiles, options.family)) {
    const result = steelBeam({ ...options, profile });
    if (result.ok && (!extraCheck || extraCheck(result))) return result;
  }
  return null;
}

// Holzträger b × h (mm): W = b·h²/6, tau = 1.5·V/(b·h); Querdruck am Lager; grösste Spannweite eines
// Einfeldträgers – alles in shared/beam-check.js (gleich in BeamSmith Web)
export { timberBeam, timberBearing, maxSpan };
