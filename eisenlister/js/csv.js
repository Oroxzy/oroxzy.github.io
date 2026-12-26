// CSV-Export von Eisenlister Web: Semikolon, UTF-8 mit BOM (Excel erkennt Umlaute), Dezimalpunkt.
// Spalten wie die Positionsliste der Richtlinie plus Revision (letzte Änderung), Gewicht, Form als Text (cm, mit Winkeln:
// «45/90-15/-90-50», damit die Tabelle wieder eingefügt werden kann) und Biegerolle.
import { positionFigures, rollText } from './rebar-core.js';
import { formTextFull } from './inputs.js';
import { revisionState } from './revision.js';
import { sshvFigure } from './figure.js';
import { matteFigures, biegeText, katalogById, mMass } from './matten.js';
import { fixed } from '../shared/format.js';

// Text, der mit = + - @ beginnt, läse Excel als Formel (auch aus einer fremden Datei oder einem Link): mit ' einleiten
const cell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  // auch vor «'=…»: das Einfügen in die App nimmt ein «'» vor = + - @ weg, die eigene Bemerkung «'-Haken» bliebe sonst nicht
  // erhalten (Änderungsprüfung 1, A3)
  if ((/^[=+\-@\t\r]/.test(s) || /^'+[=+\-@\t\r]/.test(s)) && !/^[-+]?\d+(?:[.,]\d+)?$/.test(s)) s = `'${s}`;
  // Tab auch in Anführungszeichen: sonst nähme das Einfügen in die App den Tab als Trenner (Gesamtprüfung 26.12.2026)
  return /[;"\t\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Mattenliste: je Matte Art, Typ, Masse, Stäbe (Listenmatte) und Gewicht
function mattenToCsv(l) {
  const { marks } = revisionState(l);
  const lines = [['Pos.', 'rev.', 'Stk.', 'Art', 'Typ', 'Länge m', 'Breite m', 'Ø längs mm', 'Abstand längs mm', 'Ø quer mm', 'Abstand quer mm', 'Fläche m²', 'kg je Stk.', 'Gewicht kg', 'Stahlsorte', 'Biegung', 'Bemerkung']];
  for (const m of l.matten) {
    const f = matteFigures(m);
    const k = m.art === 'lager' ? katalogById(m.katalog) : null;
    const liste = m.art === 'liste';
    lines.push([m.pos, marks.get(m.id) || '', m.stk, liste ? 'Listenmatte' : (f.cut ? 'Lagermatte Zuschnitt' : 'Lagermatte'), liste ? '' : m.typ, mMass(m.L), mMass(m.B), liste ? m.laengs.ds : '', liste ? m.laengs.e : '', liste ? m.quer.ds : '', liste ? m.quer.e : '', fixed(f.m2Total, 2), fixed(f.kgStk, 2), fixed(f.kgTotal, 2), k ? k.sorte : l.sorte, biegeText(m.biegung), m.bemerkung]);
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
    lines.push([p.pos, marks.get(p.id) || '', p.stk, p.ds, l.sorte, fixed(f.lengthM, 2), fixed(f.totalM, 2), fixed(f.kgTotal, 2), formTextFull(p.form.schenkel), f.bends ? (rollText(p) || 'd3') : '', fig.nr === 'Fix' ? '' : (fig.nr || 'frei'), fig.bg, p.bemerkung]);
  }
  return `﻿${lines.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
