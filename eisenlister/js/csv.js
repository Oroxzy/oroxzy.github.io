// CSV-Export von Eisenlister Web: Semikolon, UTF-8 mit BOM (Excel erkennt Umlaute), Dezimalpunkt.
// Spalten wie die Positionsliste der Richtlinie plus Revision (letzte Änderung), Gewicht, Form als Text (cm, mit Winkeln:
// «45/90-15/-90-50», damit die Tabelle wieder eingefügt werden kann) und Biegerolle.
import { positionFigures, rollText } from './rebar-core.js';
import { formTextFull } from './inputs.js';
import { revisionState } from './revision.js';
import { sshvFigure } from './figure.js';
import { matteFigures, biegeText } from './matten.js';

const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Mattenliste: je Matte Art, Typ, Masse, Stäbe (Listenmatte) und Gewicht
function mattenToCsv(l) {
  const { marks } = revisionState(l);
  const lines = [['Pos.', 'rev.', 'Stk.', 'Art', 'Typ', 'Länge m', 'Breite m', 'Ø längs mm', 'Abstand längs mm', 'Ø quer mm', 'Abstand quer mm', 'Fläche m²', 'kg je Stk.', 'Gewicht kg', 'Stahlsorte', 'Biegung', 'Bemerkung']];
  for (const m of l.matten) {
    const f = matteFigures(m);
    const liste = m.art === 'liste';
    lines.push([m.pos, marks.get(m.id) || '', m.stk, liste ? 'Listenmatte' : (f.cut ? 'Lagermatte Zuschnitt' : 'Lagermatte'), liste ? '' : m.typ, (m.L / 1000).toFixed(2), (m.B / 1000).toFixed(2), liste ? m.laengs.ds : '', liste ? m.laengs.e : '', liste ? m.quer.ds : '', liste ? m.quer.e : '', f.m2Total.toFixed(2), f.kgStk.toFixed(2), f.kgTotal.toFixed(2), l.sorte, biegeText(m.biegung), m.bemerkung]);
  }
  return `\uFEFF${lines.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}

export function listToCsv(model) {
  const l = model.projekt.listen[0];
  if (l.art === 'matten') return mattenToCsv(l);
  const { marks } = revisionState(l);
  const lines = [['Pos.', 'rev.', 'Stk.', 'Ø mm', 'Stahlsorte', 'abgew. Länge m', 'Totallänge m', 'Gewicht kg', 'Form (cm, Winkel nach /)', 'Biegerolle', 'SSHV-Fig.', 'BG', 'Bemerkung']];
  for (const p of l.positionen) {
    const f = positionFigures(p);
    const fig = sshvFigure(p);
    lines.push([p.pos, marks.get(p.id) || '', p.stk, p.ds, l.sorte, f.lengthM.toFixed(2), f.totalM.toFixed(2), f.kgTotal.toFixed(2), formTextFull(p.form.schenkel), f.bends ? (rollText(p) || 'd3') : '', fig.nr === 'Fix' ? '' : (fig.nr || 'frei'), fig.bg, p.bemerkung]);
  }
  return `﻿${lines.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
