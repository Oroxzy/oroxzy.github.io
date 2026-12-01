// ABS-Datei (BVBS-Richtlinie für den Datenaustausch von Bewehrungsdaten, Biegeformen 2D «BF2D») für Biegereien.
// Eine Zeile pro Position, Felder «Kennbuchstabe Wert @», Zeilenende CRLF, nur ASCII:
//   BF2D@Hj<Projekt>@r<Plan-Nr.>@i<Index>@p<Pos.>@l<Länge mm>@n<Stk>@e<kg je Stab>@d<Ø>@g<Sorte>@s<Biegerolle-Ø>@v@
//   G l<Schenkel>@w<Winkel>@ … l<letzter>@w0@  C<Prüfsumme>@
// Längen sind Aussenmasse (wie die gedruckte Liste), die Länge im Kopf ist die Summe der Schenkel, s ist der
// Innendurchmesser der Biegerolle. BVBS kennt nur einen Dorn pro Position: s ist die kleinste Rolle der Position,
// Biegungen mit einer grösseren Rolle (eigene Rolle einzelner Biegungen) stehen als Bogen r<Innenradius>@w<Winkel>@w0@
// im G-Block; die geraden Stücke daneben enden dann am Bogenbeginn (Aussenmass minus Anschnitt). Prüfsumme: 96 − (Summe der ASCII-Codes bis und mit «C»
// von «@C») mod 32. Die Richtlinie selbst (bvbs.de) ist frei erhältlich; ihr Text wird hier nicht wiedergegeben.
import { positionFigures, rollDiameter, cleanLegs, legRoll, bendSetbackMm } from './rebar-core.js';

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

export function listToBvbs(model) {
  const proj = model.projekt;
  const l = proj.listen[0];
  const notes = [];
  const lines = [];
  const withArcs = [];
  const tooShort = [];
  for (const p of l.positionen) {
    const legs = cleanLegs(p.form.schenkel);
    if (!legs.length || !(p.stk > 0)) continue;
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
  if (withArcs.length) notes.push(`Pos. ${withArcs.join(', ')}: verschiedene Biegerollen – die grösseren als Bögen (r) geschrieben, mit der Biegerei klären.`);
  if (tooShort.length) notes.push(`Pos. ${tooShort.join(', ')}: ein Schenkel ist kürzer als der Bogen der grösseren Biegerolle.`);
  if (lines.some((line) => line.length > 1000)) notes.push('Mindestens eine Position ist für BVBS zu lang (über 1000 Zeichen).');
  return { text: lines.map((line) => `${line}\r\n`).join(''), notes };
}
