// Nachweise zeigen: Zahl und Grenzwert so runden, dass die gezeigten Zahlen das Urteil tragen. 1.3497 gegen 1.35
// hiesse auf zwei Stellen „1.35 < 1.35 ✗“ – dann zeigt die App eine Stelle mehr, bis die Zahlen zum Urteil passen
// („1.3497 < 1.35“), höchstens 6 Stellen. Gilt für Kopf, Karte, Lösungsweg und Meldungen (Sicherheiten F_K, F_G,
// E_ph/E_ah, F ≥ F_min, e ≤ b/6, b′ ≥ b/2).
import { fixed } from '../shared/format.js';

export const VERDICT_MAX_DIGITS = 6;

// Was die Rechnung nicht nachweist, je [de, en] – steht in der Ergebniskarte (auch im Druck) und am Schluss des
// Lösungswegs. Vorher stand es nur im Hinweis unter der Moduswahl.
export const NOT_CHECKED = {
  // Böschung ohne den Haken „Auch frei geformte Gleitflächen“: In 27 von 934 Zufallsmodellen kippt das Urteil erst mit ihm
  slope: ['Nicht geprüft: frei geformte Gleitflächen und Zugrisse, der Haken dafür ist aus. Sie können eine kleinere Sicherheit geben.',
    'Not checked: free slip surfaces and tension cracks, the box for them is off. They can give a smaller factor of safety.'],
  wall: ['Nicht nachgewiesen: Grundbruch unter der Sohle, Geländebruch und der Beton selbst. Für σ_max und die Setzung gibt es hier keinen Grenzwert: Vergleiche sie mit den zulässigen Werten.',
    'Not checked: bearing capacity failure below the base, overall stability and the concrete itself. There is no limit for σ_max and the settlement here: compare them with the allowable values.'],
  footing: ['Nicht nachgewiesen: Gleiten, Geländebruch und der Beton selbst. Für die Setzung gibt es hier keinen Grenzwert: Vergleiche sie mit dem zulässigen Wert.',
    'Not checked: sliding, overall stability and the concrete itself. There is no limit for the settlement here: compare it with the allowable value.'],
};

// Ohne gerechnete Setzung: derselbe Satz ohne die Setzung (Entscheid 26.12.2026)
const NOT_CHECKED_NO_SETTLEMENT = {
  wall: ['Nicht nachgewiesen: Grundbruch unter der Sohle, Geländebruch und der Beton selbst. Für σ_max gibt es hier keinen Grenzwert: Vergleiche ihn mit dem zulässigen Wert.',
    'Not checked: bearing capacity failure below the base, overall stability and the concrete itself. There is no limit for σ_max here: compare it with the allowable value.'],
  footing: ['Nicht nachgewiesen: Gleiten, Geländebruch und der Beton selbst.',
    'Not checked: sliding, overall stability and the concrete itself.'],
};

// Satz [de, en] für Karte, Druck und Lösungsweg. settlement: Steht eine Setzung da? (Stützmauer, Fundament) slides:
// Das Fundament gleitet schon und das steht daneben; „Nicht nachgewiesen: Gleiten“ widerspräche dem.
export function notChecked(mode, { settlement = true, slides = false } = {}) {
  const text = (!settlement && NOT_CHECKED_NO_SETTLEMENT[mode]) || NOT_CHECKED[mode];
  if (mode !== 'footing' || !slides) return text;
  return [text[0].replace(': Gleiten, ', ': '), text[1].replace(': sliding, ', ': ')];
}

// Fundament: Satz zu ft (footing.js). Ohne Last zählt das Gleiten bei der Höchstlast
export function footingNotChecked(ft) {
  const sliding = ft && (ft.sliding || (ft.maxLoad && ft.maxLoad.sliding));
  return notChecked('footing', { settlement: Boolean(ft && ft.settlement), slides: Boolean(sliding && !sliding.ok) });
}

// Fundament: E_d,max ist nicht erreichbar, wenn es vorher gleitet, die Fuge mit dieser Ausmitte bei jeder Last über die
// halbe Sohle klafft oder die Formel nicht gilt: ein Hinweis [de, en] mit allen Gründen für Karte und Lösungsweg, sonst
// null. load: Last mit Einheit, ab der es gleitet („238.10 kN/m“, maxLoad.slideFrom)
export function footingMaxLoadNote(ft, load) {
  const ml = ft && ft.maxLoad;
  if (!ml) return null;
  const reasons = [];
  if (ml.sliding && !ml.sliding.ok) {
    reasons.push(ml.slideFrom > 0
      ? [`Das Fundament gleitet schon ab E_d = ${load}.`, `The footing slides already from E_d = ${load}.`]
      : ['Das Fundament gleitet bei jeder Last.', 'The footing slides at any load.']);
  }
  if (ml.halfOk === false) reasons.push(['Mit dieser Ausmitte klafft die Fuge bei jeder Last über mehr als die halbe Sohle.', 'With this eccentricity the joint opens beyond half the base at any load.']);
  if (ft.slopeValid === false) reasons.push(['Das Gelände ist mindestens so steil wie φ_d, die Formel gilt nicht.', 'The ground is at least as steep as φ_d, the formula does not apply.']);
  if (!reasons.length) return null;
  // an der Gleitgrenze und ohne gültige Formel ist E_d,max auch keine Grundbruchlast
  const result = ml.limit !== 'sliding' && ft.slopeValid !== false
    ? ['E_d,max und E_k,max gelten nur für den Grundbruch, sie sind keine zulässige Last.', 'E_d,max and E_k,max only apply to bearing capacity failure, they are not an allowable load.']
    : ['E_d,max und E_k,max sind keine zulässige Last.', 'E_d,max and E_k,max are not an allowable load.'];
  return [0, 1].map((k) => [['Achtung:', 'Note:'][k], ...reasons.map((r) => r[k]), result[k]].join(' '));
}

// Böschung mit Bermen: Namen der Böschungsteile, je [de, en] – „Teil 1“, „Teile 1 und 3“; ohne Nummern (null) leer. Für die Teile mit
// dem kleinsten F∞ (infinite.governing.parts) in Kopfzeile, Karte, Skizze und Lösungsweg
export function slopePartNames(parts) {
  if (!Array.isArray(parts) || !parts.length) return ['', ''];
  if (parts.length === 1) return [`Teil ${parts[0]}`, `part ${parts[0]}`];
  const [head, last] = [parts.slice(0, -1).join(', '), parts[parts.length - 1]];
  return [`Teile ${head} und ${last}`, `parts ${head} and ${last}`];
}

// Stellen, mit denen ein fester Grenzwert genau dasteht (1.35 → 2, 1.785 → 3), mindestens min
export function exactDigits(limit, min = 2) {
  if (!Number.isFinite(limit)) return min;
  for (let d = min; d < VERDICT_MAX_DIGITS; d++) if (Math.abs(Number(fixed(limit, d)) - limit) < 1e-9) return d;
  return VERDICT_MAX_DIGITS;
}

// Stellen für value gegen limit. ok: Urteil der Rechnung (mit den ungerundeten Werten). kind 'ge': Nachweis
// value ≥ limit, 'le': value ≤ limit. limitDigits: Stellen des Grenzwerts; 'exact' = so viele, wie er braucht (feste
// Grenzwerte wie 1.35, mindestens 2); null = wie value (berechnete Grenzen wie b/6).
export function verdictDigits(value, limit, ok, digits = 2, kind = 'ge', limitDigits = null) {
  const base = Number.isInteger(digits) && digits >= 0 ? digits : 2;
  if (!Number.isFinite(value) || !Number.isFinite(limit)) return base;
  const fixedLimit = limitDigits === 'exact' ? exactDigits(limit) : limitDigits;
  for (let d = base; d <= VERDICT_MAX_DIGITS; d++) {
    const v = Number(fixed(value, d));
    const l = Number(fixed(limit, fixedLimit === null ? d : fixedLimit));
    const holds = kind === 'le' ? v <= l : v >= l;
    if (holds === Boolean(ok)) return d;
  }
  return VERDICT_MAX_DIGITS;
}

// Mindestmass (erforderliche Einbindetiefe, Profillänge) auf d Stellen aufgerundet: Die gezeigte Zahl reicht immer
// (T_erf = 2.573 → „2.58“, mit 0 Stellen 4.38 → „5“). Prüfrunde 10.12.2026: vorher stand „T = 2.57 m ist kleiner als die
// massgebende Einbindetiefe 2.57 m“. Reste unter 10⁻⁶ der letzten Stelle zählen nicht (2.57000001 → „2.57“).
export function fixedUp(value, d = 2) {
  if (!Number.isFinite(value)) return fixed(value, d);
  const k = 10 ** d;
  return fixed(Math.ceil(value * k - 1e-6) / k, d);
}

// Wert zwischen 0 und limit (H′ < 0.5 m) mit mindestens d Stellen: so viele, dass die gezeigte Zahl sichtbar über 0 und
// unter limit liegt (0.004 statt „0.00“, 0.00003 statt „0.0000“). Knapp unter limit auf 4 Stellen abgeschnitten (0.4999)
export function betweenText(value, limit, d = 2) {
  if (!(value > 0 && value < limit)) return fixed(value, d);
  for (let k = d; k <= 12; k++) {
    const text = fixed(value, k);
    if (Number(text) > 0 && Number(text) < limit) return text;
    if (k >= 4 && Number(text) >= limit) return (Math.floor(value * 1e4) / 1e4).toFixed(4);
  }
  return fixed(value, 12);
}

// Stützmauer mit veränderlicher Auflast: der Fall (mit oder ohne q), der den grössten Sohldruck σ_max gibt. Oben in
// wall.soilPressure steht der Fall mit der grösseren Ausmitte e; das ist nicht immer derselbe
export const sigmaCaseOf = (sp) => (sp && sp.cases && sp.sigmaCase && sp.cases[sp.sigmaCase]) || sp;
// Sind es verschiedene Fälle?
export const sigmaDiffers = (sp) => Boolean(sp && sp.cases && sp.sigmaCase && sp.sigmaCase !== sp.governing);
// Name des senkrechten Erddrucks der Mauer (computeWall.vertical) wie im Kräfteparallelogramm, [de, en]: mit einem Anteil des Wassers E_av,ges
export const eavName = (v) => (v && v.items.some((item) => item.group === 'w' && Math.abs(item.V) > 1e-9) ? ['E_av,ges', 'E_av,tot'] : ['E_av', 'E_av']);

// Liegt die Resultierende E_av im Bereich der Mauer (bis b vor der Spornspitze und b hinter Fersenende oder Krone)? Alle Teile greifen
// zwischen Fersenende und Krone an; weiter weg liegt sie nur, wenn sich die Teile fast aufheben. Dann ohne x_av und Pfeil
export function eavPlaced(wall) {
  const [v, g] = [wall && wall.vertical, wall && wall.geometry];
  if (!v || !Number.isFinite(v.x) || !(g && g.b > 0)) return false;
  const top = g.terrainAtWall && g.terrainAtWall.right && Number.isFinite(g.terrainAtWall.right.x) ? g.terrainAtWall.right.x : g.b;
  return v.x > -g.b && v.x < Math.max(g.b, top) + g.b;
}

// Zu kleines Mass neben dem aufgerundeten erforderlichen (fixedUp): so viele Stellen, dass die gezeigte Zahl auch kleiner ist
// (30.12.2026: „T = 1.38 m“ neben „T_massg = 1.38 m“). Nur für value < need
export function fixedShort(value, need, d = 2) {
  let k = d;
  while (k < 6 && !(Number(fixed(value, k)) < Number(fixedUp(need, d)))) k += 1;
  return fixed(value, k);
}
// { value, limit, digits }: Texte der Zahl und des Grenzwerts (fixed, Minus als „-“)
export function verdictTexts(value, limit, ok, digits = 2, kind = 'ge', limitDigits = null) {
  const d = verdictDigits(value, limit, ok, digits, kind, limitDigits);
  const fixedLimit = limitDigits === 'exact' ? exactDigits(limit) : limitDigits;
  return { value: fixed(value, d), limit: fixed(limit, fixedLimit === null ? d : fixedLimit), digits: d };
}
