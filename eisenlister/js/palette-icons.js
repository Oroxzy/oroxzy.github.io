// Piktogramme der Formpalette im Stahl-Look (Variante D2 «Stahl fein», Entwurf Fable 02.12.2026), ohne DOM.
//
// Jede Form ist eine in sich massstäbliche Zeichnung EINES Stabs: sichtbare Stabbreite 3 px, der Ø ergibt sich aus dem
// Massstab (Ø = 3 px / Massstab), Biegerolle 4 Ø (Innenradius 2 Ø), Haken 7 Ø. So passen Rundungen und Haken zur
// Stabdicke (vorher war der Stab dick, die Rundung aber für Ø 10 gerechnet – die Bügelhaken verschmolzen).
// steelBar() zeichnet Rippen erst ab 6 px Breite: Das Bild wird darum vergrössert gerechnet (viewBox × S, Stab 9
// Einheiten) und vom Browser verkleinert – feine, dichte Rippen.
import { compactSvg, steelBar, geometry, fitView } from './sketch.js';
import { templateById, toSchenkel, defaultParams } from './shapes.js';

const WI = 9; // Stabbreite in viewBox-Einheiten (Feinheit der Rippen)
const BAR = 3; // sichtbare Stabbreite in px
const HOOK = 7; // Hakenlänge in Ø

// Masse nur fürs Bild (mm), damit jede Form ihre Platte füllt; H: 0 = Haken HOOK × Ø. Die Vorgabewerte der Vorlagen
// (defaultParams) bleiben davon unberührt. Beim 90°-Bügel sind A und B vertauscht, damit er wie der 135°-Bügel liegt.
export const ICON_MASSE = {
  gerade: { A: 1100 }, winkel90: { A: 800, B: 330 }, winkel: { A: 760, B: 380 }, u: { A: 520, B: 320, C: 520 },
  z: { A: 400, B: 330, C: 400 }, kroepfung: { A: 420, B: 330, C: 420 }, buegel135: { A: 500, B: 300, H: 0 },
  buegel90: { A: 300, B: 500, H: 0 }, haken1: { A: 900, H: 0 }, haken2: { A: 900, H: 0 },
  schlaufe: { A: 760, B: 760 }, stuetzbuegel: { F: 190, H: 240, T: 280 },
};

// Punkte der (bei Bügeln versetzten) Stabachse aus dem Pfad von compactSvg()
const pathPts = (svg) => {
  const m = / d="([^"]+)"/.exec(svg);
  if (!m) return [];
  const nums = m[1].match(/-?[\d.]+/g).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  return pts;
};

const cache = new Map();

// Stahl-Piktogramm der Vorlage id (w × h px); leer bei unbekannter Vorlage
export function paletteIcon(id, w = 166, h = 44) {
  const key = `${id}|${w}|${h}`;
  if (cache.has(key)) return cache.get(key);
  const tpl = templateById(id);
  let svg = '';
  if (tpl) {
    const S = WI / BAR;
    const pad = BAR / 2 + 3;
    const masse = ICON_MASSE[id] || {};
    let ds = 20;
    let legs = null;
    for (let i = 0; i < 6; i++) { // Ø und Massstab hängen voneinander ab: ein paar Runden genügen
      const prm = { ...defaultParams(tpl), ...masse };
      if (masse.H === 0) prm.H = HOOK * ds;
      legs = toSchenkel(tpl, prm);
      const g = geometry(legs, ds, 4 * ds);
      ds = BAR / fitView(g.bbox, w, h, pad).k;
    }
    const line = compactSvg(legs, ds, 4 * ds, { width: w * S, height: h * S, labels: false, stroke: WI, autoRotate: false, pad: pad * S, maxScale: 50, overlapGap: WI * 0.22 });
    svg = `<svg viewBox="0 0 ${(w * S).toFixed(1)} ${(h * S).toFixed(1)}" aria-hidden="true">${steelBar(pathPts(line), WI)}</svg>`;
  }
  cache.set(key, svg);
  return svg;
}

// «Freie Form»: gestrichelte Zickzack-Linie in der Textfarbe
export function freeFormIcon(w = 56, h = 28, stroke = 2.8, pad = 4) {
  const x = (f) => (pad + f * (w - 2 * pad)).toFixed(1);
  const y = (f) => (pad + f * (h - 2 * pad)).toFixed(1);
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M${x(0.12)} ${y(0.9)} L${x(0.36)} ${y(0.1)} L${x(0.62)} ${y(0.75)} L${x(0.88)} ${y(0.05)}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-dasharray="${stroke * 2} ${stroke * 1.6}" stroke-linejoin="round"/></svg>`;
}

export const STAR_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.4l2.35 4.76 5.25.77-3.8 3.7.9 5.23L10 14.39l-4.7 2.47.9-5.23-3.8-3.7 5.25-.77z"/></svg>';
