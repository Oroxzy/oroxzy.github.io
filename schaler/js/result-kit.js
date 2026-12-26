// Schaler – Bausteine der Karte „Ergebnis“, gleich für Schalungsdruck, Auftrieb und Grabenverbau (HTML-Strings,
// ohne DOM, damit die Tests sie prüfen). Aufbau von oben nach unten:
//   Kopf      Gesamturteil („Alle 5 Nachweise erfüllt“ / „2 von 5 Nachweisen nicht erfüllt“), massgebendes Bauteil,
//             Zahl der Warnungen und rechts die höchste Ausnutzung als Ring
//   Gruppen   Werte nach Thema (Druck, Kräfte, System): je ein Hauptwert gross, die Nebenwerte als ruhige Zeilen
//   Nachweise eine Zeile je Nachweis (designHead aus shared/steps.js), die Darstellung steht in css/schaler.css
// Farbe nach Ausnutzung wie der Balken in shared/steps.js (etaBar): grün, ab 90 % gelb, über 100 % rot.
import { designHead, percentText } from '../shared/steps.js';
import { L } from './i18n.js';

// Indizes im Fliesstext: „t_E“, „F_zul“, „f_c,0,k“, „N_K,Rd“ → t<sub>E</sub> … Tags und Links (Text und Adresse wie
// „Kapitel_2-4.pdf“) bleiben unverändert; „φ′_cv“ → φ′<sub>cv</sub>; Namen der Nutzer schreiben „_“ als &#95;
const subsText = (s) => s.replace(/([A-Za-zα-ωΣℓ]′?)_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>');
export const subs = (html) => String(html).replace(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]*>)|([^<]+)/g, (m, keep, text) => (keep || subsText(text)));

const LIMIT = 1 + 1e-9;
export const TIGHT = 0.9;
// 'good' | 'tight' | 'bad' aus der Ausnutzung (NaN und ∞: nicht erfüllt)
export const etaTone = (eta) => (!(eta <= LIMIT) ? 'bad' : eta > TIGHT ? 'tight' : 'good');

// Hauptwert einer Gruppe: { sym: 'σ<sub>max</sub>', label: 'Frischbetondruck', value: '46.00', unit: 'kN/m²', sub }
// Minuszeichen statt Bindestrich vor einer Zahl (TB11: „−150.27 kN/m“ wie in den Meldungen)
const minus = (v) => String(v).replace(/(^|[\s=(>])-(?=\.?\d)/g, '$1−');
const heroHtml = (h) => `<div class="schr-hero"><div class="schr-hero-name">${h.sym ? `<span class="schr-sym">${h.sym}</span>` : ''}${h.label ? `<span>${h.label}</span>` : ''}</div>`
  + `<div class="schr-hero-val"><strong>${minus(h.value)}</strong>${h.unit ? `<span class="schr-unit">${h.unit}</span>` : ''}</div>${h.sub ? `<div class="schr-hero-sub">${minus(h.sub)}</div>` : ''}</div>`;

// Nebenwert: { name, value, sub }; { cap } ist eine Zwischenzeile („Lagerkräfte · je m Wand“)
const rowHtml = (r) => (r.cap !== undefined
  ? `<div class="schr-row schr-row-cap"><dt>${r.cap}</dt></div>`
  : `<div class="schr-row"><dt>${r.name}</dt><dd>${minus(r.value)}</dd>${r.sub ? `<dd class="schr-row-sub">${minus(r.sub)}</dd>` : ''}</div>`);

// Gruppe: Titel, Hauptwert (oder keiner) und Nebenwerte. Ohne Inhalt entfällt sie.
export function panel(title, { main = null, rows = [] } = {}) {
  if (!main && !rows.length) return '';
  return `<section class="schr-panel${main ? '' : ' schr-panel-plain'}"><h3 class="schr-over">${title}</h3>${main ? heroHtml(main) : ''}${rows.length ? `<dl class="schr-rows">${rows.map(rowHtml).join('')}</dl>` : ''}</section>`;
}

// Ausnutzung als Text: bei ✕ nie „100“ – percentText (shared) rundet η = 1 + 5·10⁻⁹ auf „100“; dann auf die gezeigte
// Stelle aufgerundet, „100.01“ (Opus-Prüfung 26.12.2026). Gilt für Zeilen, Ring, Teile und Feldmarken.
export const BAD_ETA_MIN = 1.0001;
export const shownEta = (eta) => (eta > 1 + 1e-9 && eta < BAD_ETA_MIN ? BAD_ETA_MIN : eta);
export const etaText = (eta) => percentText(shownEta(eta));

// Ring mit der höchsten Ausnutzung (voll bei 100 %)
function ringHtml(eta) {
  const tone = etaTone(eta);
  const C = 2 * Math.PI * 26;
  const part = Math.max(0, Math.min(1, eta)) * C;
  const text = `${etaText(eta)} %`;
  return `<div class="schr-ring ${tone}" role="img" aria-label="${L('Höchste Ausnutzung', 'Highest utilisation')} ${text}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="schr-ring-track" cx="32" cy="32" r="26"/><circle class="schr-ring-val" cx="32" cy="32" r="26" stroke-dasharray="${part.toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><strong${text.length > 5 ? ' class="long"' : ''}>${text}</strong><span>${L('höchste Ausnutzung', 'highest utilisation')}</span></div>`;
}

// Name eines Nachweises im Kopf: Titel, dahinter die massgebende Stelle („Anker, Gurt B“)
const checkName = (c) => `${c.title}${c.govern ? `, ${c.govern}` : ''}`;

// Urteil über alle Nachweise: { tone, total, bad, max (Nachweis mit der höchsten endlichen Ausnutzung oder null) }
export function verdictOf(checks) {
  const bad = checks.filter((c) => c.state === 'bad');
  const rated = checks.filter((c) => c.bar !== false && Number.isFinite(c.eta));
  const max = rated.length ? rated.reduce((g, c) => (c.eta > g.eta ? c : g)) : null;
  const tone = bad.length ? 'bad' : checks.some((c) => c.state === 'warn') ? 'warn' : max && max.eta > TIGHT ? 'tight' : 'good';
  return { tone, total: checks.length, bad, max };
}

// Kopf der Karte. checks: wie für designHead ({ title, eta, state, govern, verdict, warn, bar }); warnings: Zahl der
// Warnungen in der Liste darunter; title, sub: eigener Text statt des gezählten Urteils (Auftrieb); side: eigener
// Wert rechts statt des Rings ({ sym, value, unit, sub }); caution: Zeile, die ein ✓ zu „!“ macht (Rechnung ausserhalb
// des Gültigkeitsbereichs, RA1)
export function verdictHead(checks, { warnings = 0, title = '', sub = '', side = null, caution = '' } = {}) {
  const v = verdictOf(checks);
  if (caution && v.tone !== 'bad') v.tone = 'warn';
  const n = v.bad.length;
  const head = title || (n
    ? (v.total > 1 ? L(`${n} von ${v.total} Nachweisen nicht erfüllt`, `${n} of ${v.total} checks not satisfied`) : L('Nachweis nicht erfüllt', 'Check not satisfied'))
    : v.total === 2 ? L('Beide Nachweise erfüllt', 'Both checks satisfied') : v.total > 1 ? L(`Alle ${v.total} Nachweise erfüllt`, `All ${v.total} checks satisfied`) : v.total === 1 ? L('Nachweis erfüllt', 'Check satisfied') : L('Gerechnet, ohne Nachweis', 'Calculated, no check'));
  const lines = [];
  if (caution) lines.push(caution);
  if (sub) lines.push(sub);
  else if (n) {
    lines.push(`${L('Nicht erfüllt', 'Not satisfied')}: ${v.bad.map((c) => c.title).join(' · ')}`);
    if (n > 1 && v.max && v.max.state === 'bad') lines.push(`${L('Massgebend', 'Governing')}: ${checkName(v.max)}`);
  } else if (v.max && v.total > 1) lines.push(`${L('Massgebend', 'Governing')}: ${checkName(v.max)}`);
  const pill = warnings ? `<span class="schr-pill">${warnings === 1 ? L('1 Warnung', '1 warning') : L(`${warnings} Warnungen`, `${warnings} warnings`)}</span>` : '';
  const sideHtml = side
    ? `<div class="schr-side"><strong>${side.sym ? `<span class="schr-sym">${side.sym}</span> ` : ''}${minus(side.value)}${side.unit ? `<span class="schr-unit">${side.unit}</span>` : ''}</strong>${side.sub ? `<span>${side.sub}</span>` : ''}</div>`
    : v.max ? ringHtml(v.max.eta) : '';
  const icon = v.tone === 'bad' ? '✕' : v.tone === 'warn' ? '!' : '✓';
  return `<div class="schr-verdict ${v.tone}"><span class="schr-icon" aria-hidden="true">${icon}</span><div class="schr-verdict-text"><strong class="schr-verdict-title">${head}</strong>${lines.map((x) => `<span class="schr-verdict-sub">${x}</span>`).join('')}${pill}</div>${sideHtml}</div>`;
}

// Nachweiszeilen: eine je Nachweis, mit Überschrift
export function checksHtml(checks) {
  if (!checks.length) return '';
  return `<section class="schr-checks-box"><h3 class="schr-over">${L('Nachweise', 'Checks')}</h3><div class="schr-checks">${checks.map((c) => designHead({ ...c, eta: shownEta(c.eta) })).join('')}</div></section>`;
}

// Ganze Karte: Kopf, Gruppen, Nachweise
export function resultHtml({ checks = [], panels = [], head = {}, showChecks = true }) {
  return `<div class="schr">${verdictHead(checks, head)}<div class="schr-panels">${panels.join('')}</div>${showChecks ? checksHtml(checks) : ''}</div>`;
}
