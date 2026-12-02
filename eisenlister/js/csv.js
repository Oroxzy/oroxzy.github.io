// CSV-Export von Eisenlister Web: Semikolon, UTF-8 mit BOM (Excel erkennt Umlaute), Dezimalpunkt.
// Spalten wie die Positionsliste der Richtlinie plus Revision (letzte Änderung), Gewicht, Form als Text (cm, mit Winkeln:
// «45/90-15/-90-50», damit die Tabelle wieder eingefügt werden kann) und Biegerolle.
import { positionFigures, rollText } from './rebar-core.js';
import { formTextFull } from './inputs.js';
import { revisionState } from './revision.js';
import { sshvFigure } from './figure.js';

const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function listToCsv(model) {
  const l = model.projekt.listen[0];
  const { marks } = revisionState(l);
  const lines = [['Pos.', 'rev.', 'Stk.', 'Ø mm', 'Stahlsorte', 'abgew. Länge m', 'Totallänge m', 'Gewicht kg', 'Form (cm, Winkel nach /)', 'Biegerolle', 'SSHV-Fig.', 'BG', 'Bemerkung']];
  for (const p of l.positionen) {
    const f = positionFigures(p);
    const fig = sshvFigure(p);
    lines.push([p.pos, marks.get(p.id) || '', p.stk, p.ds, l.sorte, f.lengthM.toFixed(2), f.totalM.toFixed(2), f.kgTotal.toFixed(2), formTextFull(p.form.schenkel), f.bends ? (rollText(p) || 'd3') : '', fig.nr === 'Fix' ? '' : (fig.nr || 'frei'), fig.bg, p.bemerkung]);
  }
  return `﻿${lines.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
