// Englisch in den Tests, gleich in StatiCulator Web und BeamSmith Web. Die deutschen Prüfungen und Fingerabdrücke
// laufen unverändert; hier dieselben gemeinsamen Fälle noch einmal auf Englisch:
//   – Schritt-Titel und Nachweiszeilen sind die Übersetzungen der deutschen Erwartung, die Verhältnisse gleich
//   – jeder Text hat einen Eintrag (missingTexts leer) und im Ergebnis steht kein Deutsch mehr (germanLeftovers)
//   – eigene englische Fingerabdrücke (Text und Erklärungen), gleich in beiden Apps
// Die Apps geben ihre Wörterbücher und Render-Funktionen mit (wie bei beamOutlineChecks).
import { useLang, t, t_, tr, missingTexts, browserLang } from './i18n.js';
import { stepOutline, outlineErrors } from './steps.js';
import { BEAM_OUTLINE_CASES, textHash, explainErrors } from './tests-beam.js';
import { COLUMN_OUTLINE_CASES, TENSION_CASES, stepTexts } from './tests-column.js';

// ---------- Reste auf Deutsch ----------

const GERMAN_WORDS = /(?:^|[^\p{L}])(und|oder|nicht|mit|für|von|bei|nach|aus|zum|zur|ist|sind|wird|werden|kein|keine|keinen|eine|einer|einem|einen|der|die|das|dem|den|des|auf|bis|wie|auch|nur|noch|über|unter|durch|gegen|ohne|Lager|Träger|Lasten|Feld|Stütze|Querkraft|Durchbiegung|Nachweis|Gewählt|gewählt|erfüllt|Schritt|Biegung|Holz|Stahl|Knicken|rechts|oben|unten|Einzellast|Streckenlast|Kragarm|Einspannung|massgebend|Seite|um [yz])(?=$|[^\p{L}])/gu;
const UMLAUT = /[äöüÄÖÜß]/;
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, '\'').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

// Sichtbarer Text eines HTML-Stücks (auch title/aria-label/alt/placeholder und TeX-Quelltext in <code>)
export function visibleText(html) {
  const attrs = [...String(html).matchAll(/\s(?:title|aria-label|alt|placeholder)="([^"]*)"/g)].map((m) => m[1]);
  return decode(`${String(html).replace(/<[^>]+>/g, ' ')} ${attrs.join(' ')}`).replace(/\s+/g, ' ');
}

// Deutsche Wörter (und Umlaute) in einem englischen Ergebnis; leer = in Ordnung
export function germanLeftovers(html) {
  const text = visibleText(html);
  const found = new Set();
  for (const m of text.matchAll(GERMAN_WORDS)) found.add(m[1]);
  for (const word of text.split(/[^\p{L}]+/u)) if (UMLAUT.test(word)) found.add(word);
  return [...found];
}

// fn auf Englisch ausführen; liefert { value, missing } und stellt Deutsch wieder her
export function inEnglish(dicts, fn) {
  useLang('en', ...dicts);
  try {
    const value = fn();
    return { value, missing: missingTexts() };
  } finally {
    useLang('de');
  }
}

const short = (list) => (list.length > 6 ? `${list.slice(0, 6).join(' | ')} … (${list.length})` : list.join(' | '));
const plain = (html) => decode(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// Erwarteter englischer Titel zu einem deutschen Titel als reiner Text (die Erwartungen der Fälle stehen ohne HTML,
// z. B. „Knickbeiwert kc“ für den Schlüssel „<span>Knickbeiwert k<sub>c</sub></span>“); nur auf Englisch aufrufen
function plainTranslation(dicts, text) {
  const merged = Object.assign({}, ...dicts.map((d) => (d && d.default) || d));
  if (typeof merged[text] === 'string') return plain(merged[text]);
  for (const [key, value] of Object.entries(merged)) if (key.includes('<') && plain(key) === text) return plain(value);
  return plain(t(text));
}

// Englische Texte beliebiger Ausgaben prüfen. items: [{ title, render: () => html }]
export function englishTextChecks(dicts, items) {
  return items.map(({ title, render }) => {
    let html = '';
    let missing = [];
    try {
      ({ value: html, missing } = inEnglish(dicts, render));
    } catch (error) {
      return { ok: false, text: `${title}: Fehler ${error && error.message}` };
    }
    const errors = [];
    if (missing.length) errors.push(`ohne Englisch: ${short(missing)}`);
    const left = germanLeftovers(html);
    if (left.length) errors.push(`Deutsch übrig: ${short(left)}`);
    return { ok: !errors.length && !!html, text: `${title}${errors.length ? ` (${errors.join('; ')})` : ''}` };
  });
}

// ---------- Sprachkern (shared/i18n.js) ----------

// Startsprache nach Browser, Deutsch unverändert, Platzhalter umgestellt, Muster für t_-Texte
export function i18nCoreChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: „${got}“${got === want ? '' : ` statt „${want}“`}` });
  same('Browser en-US, de', browserLang(['en-US', 'de']), 'en');
  same('Browser fr, de-CH', browserLang(['fr', 'de-CH']), 'de');
  same('Browser nur fr (Deutsch bleibt Standard)', browserLang(['fr-FR']), 'de');
  same('Browser ohne Angabe', browserLang([]), 'de');
  useLang('de');
  const n = 3;
  same('Deutsch: tr wie die Vorlage', tr`Lager ${'B'} liegt ${n} m weit`, `Lager ${'B'} liegt ${n} m weit`);
  same('Deutsch: t unverändert', t('Nachweis'), 'Nachweis');
  const dict = { 'Lager ${0} liegt ${1} m weit': '${1} m away: support ${0}', 'Gewählt: ${0}': 'Selected: ${0}', Nachweis: 'Check' };
  useLang('en', dict);
  try {
    same('Englisch: Platzhalter umgestellt', tr`Lager ${'B'} liegt ${n} m weit`, '3 m away: support B');
    same('Englisch: t', t('Nachweis'), 'Check');
    same('Englisch: t erkennt t_-Vorlage', t(t_`Gewählt: ${'IPE 300'}`), 'Selected: IPE 300');
    same('Englisch: fehlender Text bleibt und wird gemeldet', `${t('Unbekannter Text')} | ${missingTexts().join(', ')}`, 'Unbekannter Text | Unbekannter Text');
  } finally {
    useLang('de');
  }
  return checks;
}

// ---------- Gemeinsame Bemessungsfälle auf Englisch ----------

// Sollwerte der englischen Fingerabdrücke je Fall; null = nicht prüfen (gleich in beiden Apps)
export const BEAM_EXPLAIN_HASH_EN = {
  steel: 'c018b9b5', 'steel-cantilever': 'ffa1af03', 'steel-elastic': 'e62f471a', 'steel-span': '0a58d428', 'steel-manual': '34ebde08', 'steel-class3': '4e3d1e46', timber: '6fa3e7c6', 'timber-bearing': '6fa3e7c6',
};
export const COLUMN_TEXT_HASH_EN = {
  heb200: '4395eae9', hea260: '518bb936', ipe600: '8087761b', rrk200: '30288fee', 'c24-140': 'a000cc24', 'gl24h-wet': 'bd3bbb66', 'heb200-z': '5b0db7c1', 'c24-z': '79934001',
};
export const COLUMN_EXPLAIN_HASH_EN = {
  heb200: 'af440603', hea260: 'a9362e69', ipe600: '9adebbdf', rrk200: '5e66bd9c', 'c24-140': '1fdcc28a', 'gl24h-wet': '2a66d27d', 'heb200-z': '43fe529d', 'c24-z': '0844ce7e',
};
export const TENSION_TEXT_HASH_EN = { steel: '8311fb86', timber: '322c4f36' };
export const TENSION_EXPLAIN_HASH_EN = { steel: '9a36b2a0', timber: '747e6f01' };

function caseCheck(dicts, c, render, { kind, from = 0 }) {
  let html = '';
  let explained = '';
  let missing = [];
  try {
    ({ value: [html, explained], missing } = inEnglish(dicts, () => [render(c, { explain: false }), render(c, { explain: true })]));
  } catch (error) {
    return { ok: false, text: `${c.title}: Fehler ${error && error.message}` };
  }
  const errors = [];
  // Erwartungen (deutsch) übersetzen – nach useLang('en') wieder auf Englisch
  const expected = inEnglish(dicts, () => ({ steps: c.steps.map((s) => plainTranslation(dicts, s)), labels: (c.proofs || []).map(([label]) => t(label)) })).value;
  useLang('en', ...dicts);
  let outline;
  try {
    outline = stepOutline(html);
    errors.push(...outlineErrors(outline));
  } finally {
    useLang('de');
  }
  const titles = outline.steps.map((s) => s.title).slice(from);
  if (titles.join(' · ') !== expected.steps.join(' · ')) errors.push(`Schritte ${titles.join(' · ')} statt ${expected.steps.join(' · ')}`);
  if (c.proofs) {
    const labels = outline.proofs.map((p) => p.label);
    if (labels.join(' · ') !== expected.labels.join(' · ')) errors.push(`Nachweiszeilen ${labels.join(' · ')} statt ${expected.labels.join(' · ')}`);
    c.proofs.forEach(([, value], i) => {
      if (value === null) return;
      const line = outline.proofs.find((p) => p.label === expected.labels[i]);
      if (!line || line.value !== value) errors.push(`${expected.labels[i]} ${line ? line.value : '–'} statt ${value}`);
    });
  }
  if (missing.length) errors.push(`ohne Englisch: ${short(missing)}`);
  const left = germanLeftovers(`${html} ${explained}`);
  if (left.length) errors.push(`Deutsch übrig: ${short(left)}`);
  const textWant = { column: COLUMN_TEXT_HASH_EN, tension: TENSION_TEXT_HASH_EN }[kind];
  const explainWant = { beam: BEAM_EXPLAIN_HASH_EN, column: COLUMN_EXPLAIN_HASH_EN, tension: TENSION_EXPLAIN_HASH_EN }[kind];
  let hashText = '';
  if (textWant) {
    const hash = textHash(stepTexts(html).slice(from));
    hashText = `${hash}, `;
    if (textWant[c.id] && hash !== textWant[c.id]) errors.push(`englischer Text anders als erwartet (Fingerabdruck ${hash} statt ${textWant[c.id]})`);
  }
  const explain = explainErrors(explained, explainWant[c.id], from);
  errors.push(...explain.errors.map((e) => `englisch: ${e}`));
  return { ok: !errors.length, text: `${c.title}: ${titles.join(' · ')} [${hashText}Explained ${explain.hash}]${errors.length ? ` (${errors.join('; ')})` : ''}` };
}

// render: dieselben Funktionen wie für beamOutlineChecks, columnOutlineChecks und tensionOutlineChecks
export function englishDesignChecks(dicts, { beam, column, tension }) {
  const checks = [];
  if (beam) for (const c of BEAM_OUTLINE_CASES) checks.push(caseCheck(dicts, c, beam, { kind: 'beam' }));
  if (column) for (const c of COLUMN_OUTLINE_CASES) checks.push(caseCheck(dicts, c, column, { kind: 'column' }));
  // Zugstab: den ersten Schritt zeigt jede App auf ihre Art
  if (tension) for (const c of TENSION_CASES) checks.push(caseCheck(dicts, c, tension, { kind: 'tension', from: 1 }));
  return checks;
}
