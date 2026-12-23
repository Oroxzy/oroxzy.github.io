// ABS-Datei (BVBS-Richtlinie für den Datenaustausch von Bewehrungsdaten, Biegeformen 2D «BF2D», Matten «BFMA») für Biegereien.
// Eine Zeile pro Position, Felder «Kennbuchstabe Wert @», Zeilenende CRLF, nur ASCII:
//   BF2D@Hj<Projekt>@r<Plan-Nr.>@i<Index>@p<Pos.>@l<Länge mm>@n<Stk>@e<kg je Stab>@d<Ø>@g<Sorte>@s<Biegerolle-Ø>@v@
//   G l<Schenkel>@w<Winkel>@ … l<letzter>@w0@  C<Prüfsumme>@
// Längen sind Aussenmasse (wie die gedruckte Liste), die Länge im Kopf ist die Summe der Schenkel, s ist der
// Innendurchmesser der Biegerolle. BVBS kennt nur einen Dorn pro Position: s ist die kleinste Rolle der Position,
// Biegungen mit einer grösseren Rolle (eigene Rolle einzelner Biegungen) stehen als Bogen r<Innenradius>@w<Winkel>@w0@
// im G-Block; die geraden Stücke daneben enden dann am Bogenbeginn (Aussenmass minus Anschnitt). Prüfsumme: 96 − (Summe der ASCII-Codes bis und mit «C»
// von «@C») mod 32. Die Richtlinie selbst (bvbs.de) ist frei erhältlich; ihr Text wird hier nicht wiedergegeben.
// Matten (BFMA) siehe unten bei bfmaLine.
import { positionFigures, rollDiameter, cleanLegs, legRoll, bendSetbackMm } from './rebar-core.js';
import { matteFigures, katalogById, biegeDs } from './matten.js';

const MAP = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss', é: 'e', è: 'e', à: 'a', ç: 'c', Ø: 'D', ø: 'd', '°': 'Grad' };
export function asciiField(value, max = 30) {
  return String(value ?? '')
    .replace(/[äöüÄÖÜßéèàçØø°]/g, (c) => MAP[c])
    .normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
    .replace(/@/g, ' ')
    .trim()
    .slice(0, max);
}

export function checksum(textUpToC) {
  let sum = 0;
  for (let i = 0; i < textUpToC.length; i++) sum += textUpToC.charCodeAt(i);
  return 96 - (sum % 32);
}

const num = (v, decimals = 0) => {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  return decimals ? String(r) : String(Math.round(v));
};

// G-Block einer Form: { sMm (Dorn-Ø der Position), geo (ohne «G»), arcs (Anzahl Bögen), short (Schenkel zu kurz für den Bogen) }
export function geometryBlock(legs, ds, rolle = 'd3') {
  const dia = legs.slice(0, -1).map((s) => (Math.abs(s.A) >= 0.5 ? rollDiameter(ds, legRoll(s, rolle)) : null));
  const used = dia.filter((d) => d !== null);
  const sMm = used.length ? Math.min(...used) : rollDiameter(ds, rolle);
  const arc = dia.map((d) => d !== null && d > sMm + 0.5);
  let short = false;
  const parts = legs.map((s, i) => {
    const before = i > 0 && arc[i - 1] ? bendSetbackMm(legs[i - 1].A, ds, legRoll(legs[i - 1], rolle)) : 0;
    const after = i < legs.length - 1 && arc[i] ? bendSetbackMm(s.A, ds, legRoll(s, rolle)) : 0;
    if (s.L - before - after < 0) short = true;
    const L = Math.max(0, s.L - before - after);
    if (i === legs.length - 1) return `l${num(L)}@w0@`;
    if (arc[i]) return `l${num(L)}@w0@r${num(dia[i] / 2)}@w${num(s.A, 1)}@w0@`;
    return `l${num(L)}@w${num(s.A, 1)}@`;
  });
  return { sMm, geo: parts.join(''), arcs: arc.filter(Boolean).length, short };
}

// eine Position als BF2D-Zeile (ohne CRLF); geo = fertiger G-Block (sonst aus legs mit l/w-Paaren)
export function bf2dLine({ projekt = '', plan = '', index = '', pos, lengthMm, stk, kgPiece, ds, sorte, rollMm, legs, geo = null }) {
  const head = `BF2D@Hj${asciiField(projekt)}@r${asciiField(plan)}@i${asciiField(index, 10)}@p${asciiField(pos, 10)}@l${num(lengthMm)}@n${num(stk)}@e${num(kgPiece, 3)}@d${num(ds)}@g${asciiField(sorte, 10)}@s${num(rollMm)}@v@`;
  const g = `G${geo !== null ? geo : legs.map((s, i) => `l${num(s.L)}@w${i < legs.length - 1 ? num(s.A, 1) : '0'}@`).join('')}`;
  const body = `${head}${g}C`;
  return `${body}${checksum(body)}@`;
}

// ---------- Matten (BFMA) ----------
// Kopf wie BF2D, aber ohne d und mit m (Mattentyp) und b (Breite): l = Länge (Richtung der Längsstäbe), e = kg je Matte,
// s ohne Wert (flache Matte, kein Biegedorn). Lagermatten (ganz oder Zuschnitt) stehen nur mit Typ und Mass, wie im
// Beispiel der Richtlinie. Listenmatten bekommen ihre Stäbe als Stabblöcke im X-Y-System (kleinstes x und y = 0):
//   Y = Längsstäbe (laufen in y, liegen unten), X = Querstäbe (laufen in x);
//   Block «Yd8@x75@y0@l5000@e150,12@» = erster Stab bei x75 / y0, 5000 lang, dann 12 × im Abstand 150.
// Gebogene Matte: Biegeblock vor den Stäben (wie im gebogenen Beispiel der Richtlinie), «Gy» = Längsstäbe (Y) gebogen,
// «Gx» = Querstäbe (X) gebogen, Schenkel und Winkel wie bei BF2D; s = Biegerolle d3 des gebogenen Stabs.
export function bfmaLine({ projekt = '', plan = '', index = '', pos, lengthMm, widthMm, stk, kgPiece, sorte, typ = '', bars = '', bend = null, rollMm = null }) {
  const g = bend ? `G${bend.stab === 'quer' ? 'x' : 'y'}${bend.schenkel.map((x, i) => `l${num(x.L)}@w${i < bend.schenkel.length - 1 ? num(x.A, 1) : '0'}@`).join('')}` : '';
  const body = `BFMA@Hj${asciiField(projekt)}@r${asciiField(plan)}@i${asciiField(index, 10)}@p${asciiField(pos, 10)}@l${num(lengthMm)}@n${num(stk)}@e${num(kgPiece, 3)}@g${asciiField(sorte, 10)}@s${rollMm ? num(rollMm) : ''}@m${asciiField(String(typ ?? '').replace(/\s+/g, ''), 20)}@b${num(widthMm)}@v@${g}${bars}C`;
  return `${body}${checksum(body)}@`;
}

// Stabblock: n gleiche Stäbe ab (x, y), Länge l, Abstand e (mm)
export const barBlock = (axis, ds, x, y, l, n, e) => `${axis}d${num(ds, 1)}@x${num(x)}@y${num(y)}@l${num(l)}@e${n > 1 ? `${num(e)},${n - 1}` : ''}@`;

export function matteBars(m) {
  const f = matteFigures(m);
  // Längsstäbe über die Breite verteilt (Rand = Überstand der Querstäbe), Querstäbe über die Länge
  return barBlock('Y', m.laengs.ds, f.ueQ, 0, m.L, f.nL, m.laengs.e) + barBlock('X', m.quer.ds, 0, f.ueL, m.B, f.nQ, m.quer.e);
}

function mattenToBvbs(proj, l) {
  const lines = [];
  let lager = 0;
  let liste = 0;
  const bent = [];
  const noDs = [];
  const skipped = [];
  for (const m of l.matten) {
    if (!(m.stk > 0) || !(m.L > 0) || !(m.B > 0)) { skipped.push(m.pos); continue; }
    const f = matteFigures(m);
    const k = m.art === 'lager' ? katalogById(m.katalog) : null;
    if (m.art === 'liste') liste++; else lager++;
    const ds = m.biegung ? biegeDs(m) : null;
    if (m.biegung) { bent.push(m.pos); if (!ds) noDs.push(m.pos); }
    lines.push(bfmaLine({
      projekt: l.listeNr || proj.objekt,
      plan: l.planNr,
      index: l.rev,
      pos: m.pos,
      lengthMm: m.L,
      widthMm: m.B,
      stk: m.stk,
      kgPiece: f.kgStk,
      sorte: k ? k.sorte : l.sorte, // eine Lagermatte gibt es nur in ihrer Sorte
      typ: m.art === 'liste' ? `LM${m.pos}` : (k ? k.id : m.typ),
      bars: m.art === 'liste' ? matteBars(m) : '',
      bend: m.biegung,
      rollMm: ds ? rollDiameter(ds, 'd3') : null,
    }));
  }
  const notes = [];
  if (skipped.length) notes.push(`Pos. ${skipped.join(', ')}: nicht in der ABS-Datei (Stückzahl oder Mass 0).`);
  if (lager) notes.push('Lagermatten stehen mit Typ und Zuschnittmass (ohne Stäbe), wie in der BVBS-Richtlinie.');
  if (liste) notes.push('Listenmatten mit allen Stäben (Typ «LM» + Pos.).');
  if (bent.length) notes.push(`Gebogen: Pos. ${bent.join(', ')} mit Biegeblock (Gy = Längsstäbe, Gx = Querstäbe gebogen) – Annahme mit dem Mattenlieferanten klären.`);
  if (noDs.length) notes.push(`Pos. ${noDs.join(', ')}: Ø der gebogenen Stäbe unbekannt, Biegerolle (s) leer.`);
  return { text: lines.map((line) => `${line}\r\n`).join(''), notes };
}

export function listToBvbs(model) {
  const proj = model.projekt;
  const l = proj.listen[0];
  if (l.art === 'matten') return mattenToBvbs(proj, l);
  const notes = [];
  const lines = [];
  const withArcs = [];
  const tooShort = [];
  const skipped = [];
  for (const p of l.positionen) {
    const legs = cleanLegs(p.form.schenkel);
    if (!legs.length || !(p.stk > 0)) { skipped.push(p.pos); continue; }
    const f = positionFigures(p);
    const block = geometryBlock(legs, p.ds, p.rolle);
    if (block.arcs) withArcs.push(p.pos);
    if (block.short) tooShort.push(p.pos);
    lines.push(bf2dLine({
      projekt: l.listeNr || proj.objekt,
      plan: l.planNr,
      index: l.rev,
      pos: p.pos,
      lengthMm: f.lengthMm,
      stk: p.stk,
      kgPiece: f.kgPiece,
      ds: p.ds,
      sorte: l.sorte,
      rollMm: block.sMm,
      legs,
      geo: block.geo,
    }));
  }
  if (skipped.length) notes.push(`Pos. ${skipped.join(', ')}: nicht in der ABS-Datei (Stückzahl 0 oder keine Form).`);
  if (withArcs.length) notes.push(`Pos. ${withArcs.join(', ')}: verschiedene Biegerollen – die grösseren als Bögen (r) geschrieben, mit der Biegerei klären.`);
  if (tooShort.length) notes.push(`Pos. ${tooShort.join(', ')}: ein Schenkel ist kürzer als der Bogen der grösseren Biegerolle.`);
  if (lines.some((line) => line.length > 1000)) notes.push('Mindestens eine Position ist für BVBS zu lang (über 1000 Zeichen).');
  return { text: lines.map((line) => `${line}\r\n`).join(''), notes };
}
