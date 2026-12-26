// Bewehrungsgehalt: kg Betonstahl je m³ Beton, für die offene Liste und das ganze Projekt (ohne DOM, in Node testbar).
// Das Betonvolumen steht als Text in der Liste (liste.beton), auch als Rechnung: «12.5×8×0.25», «2×(4.2×0.3×2.8)».
// Gezählt wird das Stahlgewicht der Liste (Stäbe bzw. Matten) wie im Zusammenzug, ohne Distanzkörbe und Zubehör.
// Gehören mehrere Listen zum selben Beton (untere und obere Lage, Stäbe und Matten), trägt man das Volumen bei einer
// Liste ein: Das Projekt rechnet alles Stahlgewicht durch alles eingetragene Volumen.
import { escapeHtml as esc, fixed } from '../shared/format.js';
import { evalExpr } from './inputs.js';
import { summarize } from './rebar-core.js';
import { summarizeMatten } from './matten.js';

export const BETON_MAX = 100000; // m³
// ausserhalb dieser Spanne ist meist das Volumen falsch (dm³ statt m³, Komma vergessen) – nur ein Hinweis
export const GEHALT_SPANNE = { min: 10, max: 600 };

// Betonvolumen in m³: null = leer, NaN = keine gültige Zahl (auch ≤ 0 oder über BETON_MAX)
// Tausendertrennung «100 000» bzw. «1’500» zwischen Dreiergruppen gilt (die Meldung schreibt selbst «100 000 m³»;
// Gesamtprüfung 26.12.2026, G-3/E-5)
// nur echte Tausendergruppen einer ganzen Zahl («100 000», «1’500.5»): «1.5 250» oder «0.25 120» (Tippfehler) bleiben
// ungültig statt still 1.525 bzw. 0.2512 m³ (Änderungsprüfung 1, A4)
const ohneTausender = (text) => String(text ?? '').replace(/(?<![\d.,])\d{1,3}(?:[\s\u00a0’']\d{3})+(?!\d)/g, (m) => m.replace(/[\s\u00a0’']/g, ''));
export function betonM3(text) {
  const v = evalExpr(ohneTausender(text));
  if (v === null) return null;
  return Number.isFinite(v) && v > 0 && v <= BETON_MAX ? v : NaN;
}

// Betonvolumen ungültig: eine Zahl ausserhalb der Spanne (true) oder gar keine Zahl/Rechnung (false)
export const betonAusserhalb = (text) => Number.isFinite(evalExpr(ohneTausender(text)));

export const listeKg = (l) => (l.art === 'matten' ? summarizeMatten(l) : summarize(l)).totalKg;

// { kg, m3 (null ohne gültiges Volumen), ungueltig, kgm3 (null ohne Volumen) }
export function listeGehalt(l, kg = listeKg(l)) {
  const v = betonM3(l.beton);
  const m3 = v !== null && !Number.isNaN(v) ? v : null;
  return { kg, m3, ungueltig: Number.isNaN(v), kgm3: m3 ? kg / m3 : null };
}

// Projekt: alles Stahlgewicht durch alles Volumen; mit = Listen mit Volumen, ohne = Listen mit Stahl, aber ohne Volumen;
// falsch = Listen mit ungültigem Volumen [{ name, beton }] – ihr Volumen fehlt im Projektwert (gehaltHinweis meldet es)
export function projektGehalt(projekt) {
  let kg = 0;
  let m3 = 0;
  let mit = 0;
  let ohne = 0;
  const falsch = [];
  projekt.listen.forEach((l, i) => {
    const g = listeGehalt(l);
    kg += g.kg;
    if (g.m3) { m3 += g.m3; mit++; } else if (g.ungueltig) falsch.push({ name: l.listeNr || `Liste ${i + 1}`, beton: l.beton }); else if (g.kg > 0) ohne++;
  });
  return { kg, m3: mit ? m3 : null, kgm3: mit ? kg / m3 : null, mit, ohne, falsch };
}

export function gehaltHinweis(g) {
  if (!g || g.kgm3 === null || !(g.kg > 0)) return '';
  // Projekt: eine Liste mit ungültigem Volumen zählt sonst still wie «ohne Volumen» – der Wert wäre zu hoch
  if (Array.isArray(g.falsch) && g.falsch.length) {
    return `Betonvolumen ${g.falsch.map((f) => `${f.name} «${f.beton}»`).join(', ')} ist ungültig (Zahl in m³ über 0 bis 100 000 oder Rechnung) und fehlt im Projektwert – Volumen in der Liste korrigieren`;
  }
  if (g.kgm3 < GEHALT_SPANNE.min) return 'auffallend wenig Stahl je m³ – Betonvolumen prüfen';
  if (g.kgm3 > GEHALT_SPANNE.max) return 'auffallend viel Stahl je m³ – Betonvolumen prüfen (m³, nicht dm³)';
  return '';
}

export const kgm3Text = (v) => `${fixed(v, 1)} kg/m³`;

// Zeile für den Zusammenzug der App (leer ohne Volumen)
export function gehaltHtml(g) {
  if (g.ungueltig) return '<span class="gehalt warn">Bewehrungsgehalt: Betonvolumen ungültig – Zahl in m³ über 0 bis 100 000 oder Rechnung wie 12.5×8×0.25 eingeben</span>';
  if (g.kgm3 === null) return '';
  const hint = gehaltHinweis(g);
  return `<span class="gehalt${hint ? ' warn' : ''}" title="${esc(`Stahlgewicht dieser Liste ${fixed(g.kg, 2)} kg / Betonvolumen ${fixed(g.m3, 2)} m³${hint ? ` – ${hint}` : ''}`)}">Bewehrungsgehalt <b>${kgm3Text(g.kgm3)}</b> <span class="muted">(${fixed(g.m3, 2)} m³ Beton)</span>${hint ? ` <span class="gehalt-hint">${esc(hint)}</span>` : ''}</span>`;
}

// Platzhalter für Excel (leer ohne Volumen)
export function gehaltFelder(g) {
  return {
    BETON_M3: g.m3 === null ? '' : Math.round(g.m3 * 100) / 100,
    GEHALT: g.kgm3 === null ? '' : Math.round(g.kgm3 * 10) / 10,
    GEHALT_TEXT: g.kgm3 === null ? '' : `${kgm3Text(g.kgm3)} (${fixed(g.m3, 2)} m³ Beton)`,
  };
}
