// Formpalette von Eisenlister Web: häufige Biegeformen als Vorlagen mit Parametern (ohne DOM).
//
// Eine Vorlage beschreibt ihre Schenkel deklarativ: legs = [{ L: 'A', A: 90 }, { L: 'B', A: '-α' }, …]
//   L  Parameter für das Aussenmass des Schenkels (mehrere Schenkel dürfen denselben Parameter haben, z. B. Bügel)
//   A  fester Winkel in Grad oder ein Winkel-Parameter ('α', mit '-' davor für die Gegenrichtung)
// toSchenkel() erzeugt daraus die Schenkelliste, gespeichert wird immer diese Liste (mit Verweis auf die Vorlage).
// Passt eine geänderte Form nicht mehr zur Vorlage, ist sie eine freie Form (matchTemplate()).
//
// sshvNr, bg: Nummer und Bearbeitungsgrad der SSHV-Figurenliste (RL 2025 Anhang B) mit den Standardwinkeln der Form;
// die genaue Figur einer Position (Winkel, ungleiche Schenkel, Biegerolle) bestimmt figure.js. Die Piktogramme der
// Palette zeichnet die App selbst aus den Schenkeln (sketch.js), von der Figurenliste kommen nur Nummer und BG.
import { t_ } from '../shared/i18n.js';

const len = (key, label, def) => ({ key, label, def, kind: 'len' });
const ang = (key, label, def, choices = null) => ({ key, label, def, kind: 'angle', choices });

export const TEMPLATES = [
  {
    id: 'gerade', name: t_('Gerader Stab'), sshvNr: 'Fix', bg: 'Fix',
    params: [len('A', t_('Länge'), 3000)],
    legs: [{ L: 'A', A: 0 }],
  },
  {
    id: 'winkel90', name: t_('Winkel 90°'), sshvNr: '102/103', bg: '1', // 102 gleich lange Schenkel, 103 ungleiche
    params: [len('A', t_('Schenkel A'), 1000), len('B', t_('Schenkel B'), 400)],
    legs: [{ L: 'A', A: 90 }, { L: 'B', A: 0 }],
  },
  {
    id: 'winkel', name: t_('Winkel schräg'), sshvNr: '104/105', bg: '1',
    params: [len('A', t_('Schenkel A'), 1000), len('B', t_('Schenkel B'), 400), ang('α', t_('Winkel α'), 45)],
    legs: [{ L: 'A', A: 'α' }, { L: 'B', A: 0 }],
  },
  {
    id: 'u', name: t_('U-Bügel'), sshvNr: '205/206', bg: '1',
    params: [len('A', t_('Schenkel A'), 500), len('B', t_('Rücken B'), 300), len('C', t_('Schenkel C'), 500)],
    legs: [{ L: 'A', A: 90 }, { L: 'B', A: 90 }, { L: 'C', A: 0 }],
  },
  {
    id: 'z', name: t_('Z-Form'), sshvNr: '231', bg: '2',
    params: [len('A', t_('Schenkel A'), 300), len('B', t_('Steg B'), 400), len('C', t_('Schenkel C'), 300)],
    legs: [{ L: 'A', A: 90 }, { L: 'B', A: -90 }, { L: 'C', A: 0 }],
  },
  {
    id: 'kroepfung', name: t_('Kröpfung'), sshvNr: '209', bg: '1',
    params: [len('A', t_('Schenkel A'), 1500), len('B', t_('Schräge B'), 200), len('C', t_('Schenkel C'), 1500), ang('α', t_('Winkel α'), 45)],
    legs: [{ L: 'A', A: '-α' }, { L: 'B', A: 'α' }, { L: 'C', A: 0 }],
  },
  {
    id: 'buegel135', name: t_('Bügel mit 135°-Haken'), sshvNr: '553', bg: '2', closed: true,
    params: [len('A', t_('Breite A'), 300), len('B', t_('Höhe B'), 500), len('H', t_('Haken H'), 100)],
    legs: [{ L: 'H', A: 135 }, { L: 'A', A: 90 }, { L: 'B', A: 90 }, { L: 'A', A: 90 }, { L: 'B', A: 135 }, { L: 'H', A: 0 }],
  },
  {
    id: 'buegel90', name: t_('Bügel mit 90°-Haken'), sshvNr: '501', bg: '1', closed: true,
    params: [len('A', t_('Breite A'), 300), len('B', t_('Höhe B'), 500), len('H', t_('Haken H'), 100)],
    legs: [{ L: 'H', A: 90 }, { L: 'A', A: 90 }, { L: 'B', A: 90 }, { L: 'A', A: 90 }, { L: 'B', A: 90 }, { L: 'H', A: 0 }],
  },
  {
    id: 'haken1', name: t_('Stab mit Endhaken'), sshvNr: '101', bg: '1',
    params: [len('A', t_('Länge A'), 2000), len('H', t_('Haken H'), 150), ang('α', t_('Hakenwinkel'), 180, [90, 135, 180])],
    legs: [{ L: 'A', A: 'α' }, { L: 'H', A: 0 }],
  },
  {
    id: 'haken2', name: t_('Stab mit zwei Endhaken'), sshvNr: '201', bg: '1',
    params: [len('A', t_('Länge A'), 2000), len('H', t_('Haken H'), 150), ang('α', t_('Hakenwinkel'), 180, [90, 135, 180])],
    legs: [{ L: 'H', A: 'α' }, { L: 'A', A: 'α' }, { L: 'H', A: 0 }],
  },
  {
    id: 'schlaufe', name: t_('Schlaufe'), sshvNr: '101', bg: '1',
    params: [len('A', t_('Schenkel A'), 800), len('B', t_('Schenkel B'), 800)],
    legs: [{ L: 'A', A: 180 }, { L: 'B', A: 0 }],
  },
  {
    id: 'stuetzbuegel', name: t_('Stützbügel'), sshvNr: '433', bg: '2',
    params: [len('F', t_('Fuss F'), 150), len('H', t_('Höhe H'), 200), len('T', t_('Breite oben T'), 200)],
    legs: [{ L: 'F', A: -90 }, { L: 'H', A: 90 }, { L: 'T', A: 90 }, { L: 'H', A: -90 }, { L: 'F', A: 0 }],
  },
];

export const FREE_ID = 'frei';
export const templateById = (id) => TEMPLATES.find((tpl) => tpl.id === id) || null;

// Standardwerte einer Vorlage (mm bzw. Grad)
export function defaultParams(tpl) {
  return Object.fromEntries(tpl.params.map((p) => [p.key, p.def]));
}

// Winkel einer Vorlagenbiegung aus den Parametern
function angleOf(spec, params) {
  if (typeof spec === 'number') return spec;
  const neg = spec.startsWith('-');
  const key = neg ? spec.slice(1) : spec;
  const value = Number(params && params[key]);
  return (neg ? -1 : 1) * (Number.isFinite(value) ? value : 0);
}

// Schenkelliste aus Vorlage und Parametern
export function toSchenkel(tpl, params) {
  const p = { ...defaultParams(tpl), ...(params || {}) };
  return tpl.legs.map((leg) => ({ L: Math.round(Number(p[leg.L]) || 0), A: angleOf(leg.A, p) }));
}

// Abweichende Rollen einzelner Biegungen (R) beim Neuberechnen aus den Parametern behalten (gleiche Vorlage =
// gleiche Anzahl Schenkel); am letzten Schenkel gibt es keine Biegung und darum keine Rolle
export function carryRolls(schenkel, from) {
  if (!Array.isArray(from)) return schenkel;
  return schenkel.map((s, i) => {
    const R = from[i] && from[i].R;
    return R !== undefined && R !== null && i < schenkel.length - 1 ? { ...s, R } : s;
  });
}

// Parameter einer Vorlage aus einer Schenkelliste (erster Schenkel bzw. erste Biegung je Parameter)
export function paramsFromSchenkel(tpl, schenkel) {
  if (!Array.isArray(schenkel) || schenkel.length !== tpl.legs.length) return null;
  const params = {};
  tpl.legs.forEach((leg, i) => {
    if (params[leg.L] === undefined) params[leg.L] = schenkel[i].L;
    if (typeof leg.A === 'string') {
      const neg = leg.A.startsWith('-');
      const key = neg ? leg.A.slice(1) : leg.A;
      if (params[key] === undefined) params[key] = (neg ? -1 : 1) * schenkel[i].A;
    }
  });
  return params;
}

const sameLegs = (a, b) => a.length === b.length && a.every((s, i) => Math.abs(s.L - b[i].L) < 0.5 && (i === a.length - 1 || Math.abs(s.A - b[i].A) < 0.05));

// Passt die Schenkelliste (noch) zur Vorlage? Liefert die Parameter oder null.
export function matchTemplate(tpl, schenkel) {
  if (!tpl) return null;
  const params = paramsFromSchenkel(tpl, schenkel);
  if (!params) return null;
  for (const p of tpl.params) {
    if (p.kind === 'angle' && p.choices && !p.choices.includes(Math.round(params[p.key]))) return null;
    if (p.kind === 'len' && !(params[p.key] > 0)) return null;
  }
  return sameLegs(toSchenkel(tpl, params), schenkel) ? params : null;
}

// Welche Vorlage beschreibt diese Schenkelliste? (auch spiegelbildlich: alle Winkel mit umgekehrtem Vorzeichen)
export function recognize(schenkel) {
  if (!Array.isArray(schenkel) || !schenkel.length) return null;
  for (const tpl of TEMPLATES) {
    const params = matchTemplate(tpl, schenkel);
    if (params) return { tpl, params, mirrored: false };
  }
  const mirrored = schenkel.map((s) => ({ L: s.L, A: -s.A }));
  for (const tpl of TEMPLATES) {
    const params = matchTemplate(tpl, mirrored);
    if (params) return { tpl, params, mirrored: true };
  }
  return null;
}

// Welche Parameter steuert Schenkel i bzw. Biegung i? (für das Ziehen in der Skizze)
export function legParam(tpl, i) {
  return tpl && tpl.legs[i] ? tpl.legs[i].L : null;
}

export function bendParam(tpl, i) {
  if (!tpl || !tpl.legs[i] || typeof tpl.legs[i].A !== 'string') return null;
  const spec = tpl.legs[i].A;
  return { key: spec.replace(/^-/, ''), sign: spec.startsWith('-') ? -1 : 1 };
}
