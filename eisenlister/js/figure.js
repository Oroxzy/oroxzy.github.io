// SSHV-Figur und Bearbeitungsgrad einer Position (ohne DOM, in Node testbar).
//
// Quelle: Figurenliste SSHV = Anhang B der Richtlinie Betonstahlverarbeitung, 1. Auflage 2025 (SSHV/SIA), öffentlich
// auf sshv.ch. Die erste Ziffer der Nummer ist die Anzahl Biegungen (205 = 2 Biegungen). Der Bearbeitungsgrad (BG)
// ist die Grundlage der Verrechnung (RL Ziff. 7): Fix, 1, 2 oder S. Immer BG S (oder nach Aufwand) sind Formen
// ausserhalb der Figurenliste, Biegerollen ≠ d3, geschlossene Bügel unter 21 cm und räumliche Formen (RL 7.3–7.5).
// Die App zeichnet ihre Formen selbst; von der Figurenliste übernimmt sie nur Nummer und BG zum Nachschlagen.
// Zuordnung der Palette: Notiz «SSHV-Figurenliste» (02.12.2026). 102/103 (Winkel 90°) unterscheidet die Liste nur
// zeichnerisch: 102 mit gleich langen Schenkeln, 103 mit ungleichen – wie 205/206 beim U (Fassungen 2014 und 2025
// gleich; aus den Zeichnungen abgeleitet, nicht als Text belegt). Beide sind BG 1.
import { templateById, matchTemplate, recognize } from './shapes.js';
import { cleanLegs, legRoll, positionFigures, isCustomRoll, checkPosition, summarize, rollNorm } from './rebar-core.js';

export const SSHV_SOURCE = 'Figurenliste SSHV (Richtlinie Betonstahlverarbeitung 2025, Anhang B)';
export const BG_ORDER = ['Fix', '1', '2', 'S'];

const near = (a, b) => Math.abs(Math.abs(a) - b) < 0.6;
// Winkel 90°: 102 mit gleich langen Schenkeln (auf 5 mm), sonst 103
const l90 = (legs) => (Math.abs(legs[0].L - legs[1].L) <= 5 ? '102' : '103');

// Nummer und BG einer Palettenform nach ihren Massen und Winkeln; null = nicht in der Figurenliste
function paletteFigure(id, legs, rolle) {
  const bend = (i) => Math.abs(Number(legs[i] && legs[i].A) || 0);
  switch (id) {
    case 'gerade': return ['Fix', 'Fix'];
    case 'winkel90': return [l90(legs), '1'];
    case 'winkel': return bend(0) < 4 ? null : near(bend(0), 90) ? [l90(legs), '1'] : near(bend(0), 180) ? ['101', '1'] : [bend(0) < 90 ? '104' : '105', '1'];
    case 'u': return [legs[0].L === legs[2].L ? '205' : '206', '1'];
    case 'z': return ['231', '2'];
    case 'kroepfung': return near(bend(0), 90) ? ['231', '2'] : bend(0) >= 4 && bend(0) < 90 ? ['209', '1'] : null; // stumpf (z. B. zwei 180°-Haken): keine Kröpfung
    case 'buegel135': return ['553', '2'];
    case 'buegel90': return ['501', '1'];
    case 'haken1': return near(bend(0), 180) ? ['101', '1'] : near(bend(0), 135) ? ['105', '1'] : [l90(legs), '1'];
    case 'haken2': return near(bend(0), 180) ? ['201', '1'] : near(bend(0), 135) ? ['221', '1'] : ['205', '1'];
    case 'schlaufe': return isCustomRoll(legRoll(legs[0], rolle)) ? ['184', 'S'] : ['101', '1']; // 184 = Schlaufe mit grossem Radius
    case 'stuetzbuegel': return ['433', '2'];
    default: return null;
  }
}

// Schenkel ohne Biegung (|A| < 0.5°) mit dem nächsten zusammenlegen: 200 und 300 in einer Flucht sind ein Schenkel
// von 500 – sonst passte die Form zu keiner Palettenform mehr
function mergeStraight(legs) {
  const out = [];
  for (const s of legs) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(Number(prev.A) || 0) < 0.5) out[out.length - 1] = { ...s, L: prev.L + s.L };
    else out.push({ ...s });
  }
  return out;
}

// Schenkel rückwärts (Haken am Anfang statt am Ende): Längen umgekehrt, Winkel mitgeschoben
function reversed(legs) {
  const n = legs.length;
  return legs.map((_, i) => ({ L: legs[n - 1 - i].L, A: i < n - 1 ? legs[n - 2 - i].A : 0 }));
}

// Palettenform zu den Schenkeln: gespeicherte Vorlage, sonst erkannt (auch gespiegelt oder rückwärts)
function findTemplate(form, legs) {
  const tpl = templateById(form && form.vorlage);
  if (tpl && matchTemplate(tpl, legs)) return { tpl, legs };
  const hit = recognize(legs);
  if (hit) return { tpl: hit.tpl, legs: hit.mirrored ? legs.map((s) => ({ ...s, A: -s.A })) : legs };
  const back = reversed(legs);
  const hit2 = recognize(back);
  if (hit2) return { tpl: hit2.tpl, legs: back };
  return null;
}

// { nr, bg, reasons, known } – nr null: Form nicht in der Palette (die Biegerei ordnet sie zu, sonst BG S);
// reasons: warum BG S statt des BG der Figur
export function sshvFigure(position) {
  const ds = position && position.ds;
  // eigene Rolle mit genau dem d3-Durchmesser gilt als d3 (rollNorm, RL 7.3)
  const legs = mergeStraight(cleanLegs(position && position.form ? position.form.schenkel : [])).map((s) => (s.R !== undefined && s.R !== null ? { ...s, R: rollNorm(s.R, ds) } : s));
  const rolle = rollNorm((position && position.rolle) || 'd3', ds);
  const bends = legs.slice(0, -1).filter((s) => Math.abs(s.A) >= 0.5);
  if (!bends.length) return { nr: 'Fix', bg: 'Fix', reasons: [], known: true };
  const found = findTemplate(position.form, legs);
  const base = found ? paletteFigure(found.tpl.id, found.legs, rolle) : null;
  const reasons = [];
  if (bends.some((s) => legRoll(s, rolle) !== 'd3')) reasons.push('Biegerolle ≠ d3 (RL 7.3)');
  const f = positionFigures(position);
  if (f.closed && f.lengthMm < 210) reasons.push('geschlossener Bügel unter 21 cm (RL 7.4)');
  if (!base) return { nr: null, bg: 'S', reasons: ['Form nicht in der Palette: die Biegerei ordnet sie der Figurenliste zu, sonst BG S (RL 7.3)', ...reasons], known: false };
  return { nr: base[0], bg: reasons.length ? 'S' : base[1], reasons, known: true };
}

// Prüfungen einer Position (checkPosition) mit der erkannten Figur: «Freie Form: Die Biegerei ordnet die Figur zu»
// nur, wenn die Form weder aus der Palette stammt noch als SSHV-Figur erkannt wird (auch gespiegelt oder rückwärts
// erfasst) – sonst stünde der Hinweis neben «SSHV 231 · BG 2»
export function checkWithFigure(position) {
  const fromPalette = Boolean(position && position.form && position.form.vorlage) || sshvFigure(position).known;
  return checkPosition(position, { fromPalette });
}

// kurzer Text für Liste, Editor, CSV: «SSHV 205 · BG 1», «freie Form · BG S?»
export function figureText(fig) {
  if (!fig) return '';
  if (fig.nr === 'Fix') return 'Fix';
  return fig.known ? `SSHV ${fig.nr} · BG ${fig.bg}` : 'freie Form · BG S?';
}

// Gewicht je Bearbeitungsgrad (Fix, 1, 2, S) – zum Abschätzen der Kosten; freie Formen zählen zu S, «frei» ist der Teil
// von S aus freien Formen. Die Summen gehen genau auf: Je Ø wird das Gewicht des Zusammenzugs (Meter je Ø × kg/m, RL
// Anhang A) nach den Metern auf die Bearbeitungsgrade verteilt, auf 0.01 kg genau (grösster Rest). So ergibt 1 + 2 + S genau
// «Total bearbeitet» und Fix genau «Total Fix» (Gesamtprüfung 26.12.2026: vorher Summe der gerundeten Zeilen, bis 0.03 kg daneben).
// sum/teile (frei): Zusammenzug bzw. Positionswerte schon gerechnet – die App gibt ihren Zeilen-Cache (rowParts), sonst rechnete
// jeder Tab die ganze Liste neu (Bereich 8, L4: 999 Positionen, gedrosselt Tab 343 statt 280 ms wie live)
export function weightByBg(liste, { sum = summarize(liste), teile = (p) => ({ f: positionFigures(p) }) } = {}) {
  const cents = new Map(); // 'f'/'b' + Ø → { 1, 2, S, frei } in cm (Meter × 100, ganzzahlig)
  for (const p of (liste && liste.positionen) || []) {
    const t = teile(p);
    const f = t.f;
    if (!(f.ds > 0) || !(f.totalM > 0)) continue;
    const key = (f.fix ? 'f' : 'b') + f.ds;
    if (!cents.has(key)) cents.set(key, { 1: 0, 2: 0, S: 0, frei: 0 });
    const fig = f.fix ? null : (t.fig || sshvFigure(p));
    const k = !fig ? 1 : !fig.known ? 'frei' : (fig.bg === 'Fix' ? 1 : fig.bg);
    cents.get(key)[k] += Math.round(f.totalM * 100);
  }
  const out = { Fix: 0, 1: 0, 2: 0, S: 0, frei: 0 };
  const split = (row, fix) => {
    const total = Math.round(row.kg * 100); // Gewicht der Zeile im Zusammenzug in 0.01 kg
    if (fix) { out.Fix += total; return; }
    const m = cents.get('b' + row.ds) || { 1: 0, 2: 0, S: 0, frei: 0 };
    const keys = ['1', '2', 'S', 'frei'];
    const mSum = keys.reduce((a, k) => a + m[k], 0);
    if (!(mSum > 0)) { out.S += total; return; }
    const parts = keys.map((k) => ({ k, exact: (total * m[k]) / mSum }));
    parts.forEach((p) => { p.n = Math.floor(p.exact + 1e-9); });
    let rest = total - parts.reduce((a, p) => a + p.n, 0);
    [...parts].sort((a, b) => (b.exact - b.n) - (a.exact - a.n)).forEach((p) => { if (rest > 0 && m[p.k] > 0) { p.n += 1; rest -= 1; } });
    parts.forEach((p) => { out[p.k] += p.n; });
  };
  for (const row of sum.fix) split(row, true);
  for (const row of sum.bearb) split(row, false);
  out.S += out.frei;
  for (const k of Object.keys(out)) out[k] = out[k] / 100;
  return out;
}
