// Bausteine des Lösungswegs, gleich in StatiCulator Web und BeamSmith Web (Grundregel: beide Apps sehen
// gleich aus und haben denselben Aufbau). Alle Schritte – Statik und Bemessung – entstehen hier, die Apps
// liefern nur den Inhalt.
//
// Aufbau eines Schritts (wie in den Musterlösungen der Bauschule):
//   step(nummer, titel, hinweis, inhalt)   nummeriert, Titel links, Ergebnis daneben (step-list.js ordnet um)
//   given(html)   Angabe, die man abschreibt (Profilwerte, Festigkeiten, Lastbeiwert) – bleibt im Prüfungsmodus
//   note(html)    Erklärung – im Prüfungsmodus ausgeblendet
//   eq(tex)       Formelzeile mit eingesetzten Zahlen
//   res(tex)      Ergebnis, doppelt unterstrichen (in TeX selbst setzen: underlined(…) = \underline{\underline{…}})
//   src(ref)      Seitenangabe zum Nachschlagen („C4/21 S. 39“), am Ende einer Zeile (eqSrc, givenSrc, resSrc)
//   why(…)        „Warum?“-Box, nur im Erklärmodus
// Jeder Nachweis endet mit proofStep(): „Nachweis“ mit der Zeile  N_d / N_K,Rd = 850 / 877 = 0.97 < 1.0 ✓.
// Die Zwischenschritte zeigen den berechneten Wert (M_Rd = 140.6 kNm), keine Vergleiche „≤ ✓“; Prozent und
// Balken stehen nur im Ergebniskopf (designHead). stepOutline() liest die Gliederung für die Tests.
import { escapeHtml, fixed, texName } from './format.js';
import { BOOKS } from './sources.js';
import { t, t_, tr, isEnglish } from './i18n.js';

// Umbruch in einer Formelzeile (inline): KaTeX bricht von sich aus nach jedem „=“ und nach „+“/„−“ um. Nach einem „=“
// stand dann der Wert allein auf der nächsten Zeile („ℛ₁ =“ | „46.66 kNm²“). Darum: vor jedem Relationszeichen auf
// oberster Ebene (=, ≈, <, >, ≤, ≥, ⇒) darf die Zeile brechen (\allowbreak), direkt danach nie (\nobreak). Nach „+“/„−“
// bleibt der Umbruch erlaubt, lange Summen passen so weiter auf schmale Bildschirme. In Klammern ({…}, \left…\right)
// wird nichts eingefügt: Brüche, Ergebnisse (\underline{…}) und markierte Glieder bleiben ganz.
const REL_AT = /^(?:\\approx|\\leq|\\geq|\\le|\\ge|\\Rightarrow)(?![a-zA-Z])/;
export function breakBeforeRelations(source) {
  const s = String(source);
  let out = '';
  let depth = 0;
  let lr = 0; // \left … \right
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const word = s.slice(i).match(/^\\([a-zA-Z]+|.)/);
      const name = word ? word[1] : '';
      if (name === 'left') lr++;
      else if (name === 'right') lr = Math.max(0, lr - 1);
      const rel = depth === 0 && lr === 0 && out.trim() ? s.slice(i).match(REL_AT) : null;
      if (rel) {
        out += `\\allowbreak ${rel[0]}\\nobreak `;
        i += rel[0].length - 1;
        continue;
      }
      out += word ? word[0] : c;
      i += (word ? word[0].length : 1) - 1;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && lr === 0 && out.trim() && (c === '=' || c === '<' || c === '>')) {
      out += `\\allowbreak ${c}\\nobreak `;
      continue;
    }
    out += c;
  }
  return out;
}

// Fertige KaTeX-Ausgabe je Quelltext und Modus: Nach jeder Eingabe entsteht der ganze Lösungsweg neu, die meisten
// Formeln sind aber gleich geblieben (BeamSmith G-L2: bei grossen Systemen ~0.45 s KaTeX je Taste). Gilt nur für
// dasselbe KaTeX-Objekt (die Tests tauschen es aus). Behalten wird nur, was in einer der letzten TEX_KEEP Runden
// gebraucht wurde (Runde = eine Aufgabe des Browsers, die Formeln setzt, etwa ein ganzer Lösungsweg): Formeln mit
// alten Zahlen fallen weg. Vorher blieb alles bis 6000 Einträge, der Speicher wuchs beim Tippen bis ~53 MB
// (Abnahme BL-1). TEX_CACHE_MAX bleibt als harte Grenze.
const TEX_CACHE_MAX = 6000;
const TEX_KEEP = 4;
const texCache = new Map(); // Schlüssel → { html, round }
let texCacheOwner = null;
let texRound = 0;
let texRoundOpen = false;

// Runde schliessen: was in den letzten TEX_KEEP Runden nicht gebraucht wurde, fällt weg (auch für die Tests)
export function texCacheRound() {
  texRoundOpen = false;
  texRound++;
  for (const [key, entry] of texCache) if (entry.round <= texRound - TEX_KEEP) texCache.delete(key);
  return texCache.size;
}

export function tex(source, display = false) {
  if (typeof window !== 'undefined' && window.katex) {
    if (texCacheOwner !== window.katex) {
      texCache.clear();
      texCacheOwner = window.katex;
    }
    if (!texRoundOpen) {
      texRoundOpen = true;
      setTimeout(texCacheRound, 0);
    }
    const key = `${display ? 'D' : 'I'}${source}`;
    const known = texCache.get(key);
    if (known !== undefined) {
      known.round = texRound;
      return known.html;
    }
    if (texCache.size >= TEX_CACHE_MAX) texCache.clear();
    const html = texUncached(source, display);
    texCache.set(key, { html, round: texRound });
    return html;
  }
  return `<code>${escapeHtml(source)}</code>`;
}

function texUncached(source, display) {
  {
    const render = (part) => {
      const html = window.katex.renderToString(display ? part : breakBeforeRelations(part), {
        throwOnError: false,
        displayMode: display,
        strict: 'ignore',
        // \htmlData markiert Glieder für den Hover (Last und Hebelarm in der Skizze) und den Drehsinn (data-rot)
        trust: (context) => context.command === '\\htmlData',
      });
      // In der Annotation (Quelltext für Bildschirmleser, Kopieren und die Tests) steht die Formel ohne die
      // eingefügten Umbruchbefehle
      if (display) return html;
      return html.replace(/(<annotation encoding="application\/x-tex">)[\s\S]*?(<\/annotation>)/, (all, open, close) => `${open}${escapeHtml(part).replace(/&#39;/g, "'")}${close}`);
    };
    // Mehrere Werte in einer Zeile („M_max = …,\qquad M_min = …“): jeder Wert für sich und ohne Umbruch – die
    // Zeile bricht nur zwischen den Werten um, nie hinter einem „=“ mitten in einem Wert. Bei \allowbreak darf
    // ein Wert vor einem Zusatz umbrechen („M_max = 134.62 kNm“ | „(x = 6.00 m)“); der Zusatz steht sonst mit
    // kleinem Abstand dahinter (.tex-joined), nicht mit dem grossen zwischen zwei Werten
    const pieces = display ? [{ tex: source, glue: false }] : texPieces(source);
    if (pieces.length < 2) return render(source);
    return pieces.map((piece, i) => `<span class="tex-part${pieces[i + 1] && pieces[i + 1].glue ? ' tex-joined' : ''}">${render(piece.tex)}</span>`).join(' ');
  }
}

// TeX ausserhalb von Klammern teilen: an „,\qquad“ (zwei Werte; das Komma bleibt beim linken Teil) und an
// „\allowbreak“ (Umbruch erlaubt; der Teil danach hängt am Teil davor: glue). Leerraum und TeX-Abstände (\ , \,)
// an einem \allowbreak fallen weg, den Abstand gibt dort CSS. Liefert [{ tex, glue }].
export function texPieces(source) {
  const pieces = [];
  let depth = 0;
  let start = 0;
  let glue = false;
  const s = String(source);
  const cut = (end, nextGlue) => {
    pieces.push({ tex: s.slice(start, end), glue, joined: nextGlue });
    glue = nextGlue;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      if (depth === 0 && s.startsWith('\\allowbreak', i) && !/[a-zA-Z]/.test(s[i + 11] || '')) {
        cut(i, true);
        start = i + 11;
        i += 10;
        continue;
      }
      i++; // Befehl bzw. maskiertes Zeichen (\{ \} \\): das nächste Zeichen zählt nicht als Klammer
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0 && s.startsWith('\\qquad', i + 1) && !/[a-zA-Z]/.test(s[i + 7] || '')) {
      cut(i + 1, false);
      start = i + 7;
      i += 6;
    }
  }
  cut(s.length, false);
  const space = /(?:\s|\\[ ,;:])+/;
  return pieces
    .map((p) => {
      let tex = p.tex;
      if (p.glue) tex = tex.replace(new RegExp(`^${space.source}`), '');
      if (p.joined) tex = tex.replace(new RegExp(`${space.source}$`), '');
      return { tex: tex.trim(), glue: p.glue };
    })
    .filter((p) => p.tex);
}

// Nur die TeX-Teile (Tests und ältere Aufrufer)
export function texParts(source) {
  return texPieces(source).map((p) => p.tex);
}

// Einheit hinter einer Zahl; Hochzahlen wie in „N/mm^2“ werden echt hochgestellt
export const unit = (u) => `\\,\\text{${u.replace(/\^(\d)/g, '}^{$1}\\text{')}}`;

export function step(number, title, hint, bodyHtml) {
  // Titel und Untertitel kommen deutsch (explain.js und die Tests erkennen die Schritte daran), übersetzt wird hier
  return `<section class="sol-step"><h3><span class="sol-num">${number}</span>${t(title)}${hint ? `<span class="sol-hint">${t(hint)}</span>` : ''}</h3>${bodyHtml}</section>`;
}

export const eq = (source) => `<div class="sol-eq">${tex(source)}</div>`;
export const res = (source) => `<div class="sol-res">${tex(source)}</div>`;
export const note = (html) => `<p class="sol-note">${html}</p>`;
export const given = (html) => `<p class="sol-note sol-given">${html}</p>`;

// TeX: Ergebnis doppelt unterstrichen, z. B. res(`M_{Rd} = ${underlined('140.6\\,kNm')}`)
export const underlined = (source) => `\\underline{\\underline{${source}}}`;
// TeX: Haken bzw. Kreuz hinter einer Bedingung (grün erfüllt, rot nicht erfüllt)
export const checkMark = (good) => (good ? '\\ {\\color{#15803d}\\checkmark}' : '\\ {\\color{#b91c1c}\\times}');

// Aufzählung „a, b und c“ (englisch „a, b and c“) statt „a und b und c“; ein Eintrag allein bleibt, wie er ist
export function listText(items) {
  const list = items.map(String);
  if (list.length < 2) return list.join('');
  return `${list.slice(0, -1).join(', ')}${t(' und ')}${list[list.length - 1]}`;
}

// Index „erforderlich“ bzw. „zulässig“ in Formeln (W_{pl,y,erf}, A_{v,erf}, w_{zul}): englisch req (required) und lim
// (limit). Wird beim Erzeugen des Lösungswegs gelesen, also in der Sprache, die dann gilt.
export const subReq = () => (isEnglish() ? 'req' : 'erf');
export const subLim = () => (isEnglish() ? 'lim' : 'zul');

// TeX: „=“ oder „≈“ vor einem Ergebnis. Gerechnet wird immer mit den genauen Werten; die Zeile zeigt die eingesetzten
// Zahlen aber gerundet. Ergibt die Rechnung mit den gezeigten Zahlen (calc) nicht genau das gezeigte Ergebnis
// (shown, Text wie „38.98“ oder „−3.41“ mit echtem Minus), steht „≈“ – z. B. 73.13 − 34.14 ≈ 38.98, weil genau
// 73.125 − 34.141 = 38.984. Eine Regel für alle Apps: Lösungsweg, Bemessung, Herleitung am Zeiger.
// Jedes „≈“, das relation() liefert, wird gezählt (Markierung für roundingNote, siehe unten).
export function relation(calc, shown) {
  const text = String(shown).trim();
  const digits = (text.split('.')[1] || '').length;
  const exact = Number.isFinite(calc) && fixed(calc, digits) === fixed(shownNumber(text), digits);
  if (!exact) approxCount++;
  return exact ? '=' : '\\approx';
}

// Gezeigte Zahl als Wert: „−3.41“ (echtes Minus), „1 234.5“ (Tausenderabstand) – für relation() und gezeigte Summen
export function shownNumber(text) {
  return Number(String(text).trim().replace(/[−–]/g, '-').replace(/[\s  ]/g, ''));
}

// Summe gezeigter Glieder (Texte mit Vorzeichen) und „=“ oder „≈“ zum gezeigten Ergebnis:
// sumRelation([['+', '3.36'], ['−', '9.96'], ['+', '3.18']], '−3.41') → { calc: −3.42, rel: '\\approx' }
export function sumRelation(terms, shown) {
  const calc = terms.reduce((sum, [sign, text]) => sum + (/^[-−–]$/.test(String(sign)) ? -1 : 1) * shownNumber(text), 0);
  return { calc, rel: relation(calc, shown) };
}

// Gemeinsamer Hinweis zu „≈“ (alle Apps gleich): steht unter dem Kopf des Lösungswegs, sobald im Lösungsweg ein „≈“
// aus relation() steht. Erkannt wird das an einer Markierung, nicht am Zeichen im HTML: Die „Warum?“-Kästen der Stufe
// „Erklärt“ erklären „≈“ im Text und lösten den Hinweis sonst fälschlich aus. Ablauf:
//   const mark = approxMark();            vor dem Aufbau des Lösungswegs
//   … Schritte bauen (relation() zählt jedes „≈“) …
//   roundingNote(mark) + schritte         Hinweis nur, wenn seit mark ein „≈“ entstand
// Wer einen Aufbau verwirft und neu beginnt (Fachwerker baut einen Schritt mit mehr Stellen neu), setzt die Zählung
// mit approxRewind(mark) auf den Stand davor zurück. Ein „≈“, das nicht aus relation() kommt, zählt nicht.
let approxCount = 0;
export const approxMark = () => approxCount;
export const approxRewind = (mark) => { approxCount = mark; };
export const ROUNDING_NOTE = t_('≈: Mit den gezeigten, gerundeten Zahlen geht die Rechnung nicht genau auf.');
export const roundingNoteHtml = () => `<p class="sol-round-note">${escapeHtml(t(ROUNDING_NOTE))}</p>`;
export const roundingNote = (mark) => (Number.isFinite(mark) && approxCount > mark ? roundingNoteHtml() : '');

// ---------- Gleichgewicht: ΣH = 0, ΣV = 0, ΣM = 0 ----------
// Eine Schreibweise für alle Statik-Apps (StatiCulator, BeamSmith, Fachwerker; Prüfrunde 2, X-4):
//   Titel ohne Abstand: „ΣH = 0“, „ΣV = 0“, „ΣM = 0 (DP: B)“, „Kontrolle: ΣM = 0 (DP: A)“ (sumTitle, checkTitle)
//   Glieder der Momentensumme mit Einheiten: „↻ 10.00 kN · 2.00 m“ (momentTerm, turn); ein Symbolpaar ↻ / ↺ und
//   ein Satz dazu (SENSE_HINT); Ergebnisse immer mit Einheit: „A_x = 0.00 kN“ (reactionTex);
//   „Keine waagrechten Kräfte.“ (NO_HORIZONTAL); Drehpunkt-Knöpfe direkt im Schritt (pivotSwitch).
// Der Drehsinn ist nur am Pfeil farbig (data-rot, Farben in shared/app.css): violett ↻, grau ↺ – frei von den
// Kraftfarben der Apps (Lasten rot, Lagerkräfte grün; Fachwerker zusätzlich Rot = Druck, Türkis = Zug).
// Titel und Hinweise kommen deutsch und markiert zurück; step() übersetzt sie.

export function sumTitle(axis, pivot = '') {
  if (axis === 'M') return t_`ΣM = 0 (DP: ${pivot})`;
  return axis === 'H' ? t_('ΣH = 0') : t_('ΣV = 0');
}
export const checkTitle = (pivot) => t_`Kontrolle: ΣM = 0 (DP: ${pivot})`;
export const AXIS_HINT = { H: t_('Kräfte nach rechts positiv'), V: t_('Kräfte nach oben positiv') };
export const SENSE_HINT = t_('<span class="rot" data-rot="cw">↻</span> im Uhrzeigersinn positiv · <span class="rot" data-rot="ccw">↺</span> gegen den Uhrzeigersinn negativ');
export const NO_HORIZONTAL = t_('Keine waagrechten Kräfte.');
// Drehsinn als Zeichen im Text (Gliedertabelle, Hinweise): ↻ bzw. ↺, farbig wie in der Formel
export const senseHtml = (sense) => (sense > 0 ? '<span class="rot" data-rot="cw">↻</span>' : sense < 0 ? '<span class="rot" data-rot="ccw">↺</span>' : '–');

// TeX: Drehsinn-Pfeil vor einem Glied (sense > 0: ↻ im Uhrzeigersinn, < 0: ↺), als Zeichen (nicht als Relation)
export const senseTex = (sense) => `\\htmlData{rot=${sense > 0 ? 'cw' : 'ccw'}}{{${sense > 0 ? '\\circlearrowright' : '\\circlearrowleft'}}}`;
export const turn = (sense, body) => `${senseTex(sense)}\\, ${body}`;

// TeX: Glied der Momentensumme „Kraft · Hebelarm“ mit Einheiten. force ist schon Text: gezeigte Zahl (forceUnit 'kN'),
// ein Name wie „A_{z}“ oder ein Produkt „(q · l)“ mit eigenen Einheiten (forceUnit '')
export function momentTerm(force, lever, forceUnit = 'kN') {
  return `${force}${forceUnit ? unit(forceUnit) : ''} \\cdot ${lever}${unit('m')}`;
}

// Glieder mit Vorzeichen zu einer Summe verbinden: [{ sign, body }] → „a - b + c“ (ohne Glieder „0“)
export function signedSum(items) {
  let out = '';
  items.forEach((item, index) => {
    const negative = item.sign < 0;
    if (index === 0) out += negative ? `-${item.body}` : item.body;
    else out += negative ? ` - ${item.body}` : ` + ${item.body}`;
  });
  return out || '0';
}

// TeX der Bedingung: „ΣH = 0:  A_x + 5.00 = 0“, „ΣM_(B) = 0:  …“ (axis 'H', 'V' oder 'M' mit Drehpunkt)
export function equationTex(axis, items, pivot = '') {
  const lhs = axis === 'M' ? `\\Sigma M_{(${pivot})}` : `\\Sigma ${axis}`;
  return `${lhs} = 0{:}\\quad ${signedSum(items)} = 0`;
}

const ARROW_TEX = { up: '\\uparrow', down: '\\downarrow', right: '\\rightarrow', left: '\\leftarrow' };

// TeX: Lagerkraft als Ergebnis, doppelt unterstrichen und immer mit Einheit: „A_z = 108.65 kN ↑“, null „A_x = 0.00 kN“,
// negativ „B_z = −12.00 kN ⇒ 12.00 kN ↓“. dirs: Richtung bei positivem und negativem Wert (['up', 'down'] bzw.
// ['right', 'left']). rel: „=“ oder „≈“ (relation()), wenn der Wert direkt aus gezeigten Zahlen folgt.
export function reactionTex(name, value, decimals, dirs = ['up', 'down'], unitText = 'kN', rel = '=') {
  const shown = fixed(value, decimals);
  const head = `${texName(name)} ${rel} `;
  if (Number(shown) === 0) return underlined(`${head}${shown}${unit(unitText)}`);
  const arrow = ARROW_TEX[value >= 0 ? dirs[0] : dirs[1]];
  const magnitude = fixed(Math.abs(value), decimals);
  if (value >= 0) return underlined(`${head}${magnitude}${unit(unitText)}\\ ${arrow}`);
  return `${head}${shown}${unit(unitText)}\\ \\Rightarrow\\ ${underlined(`${magnitude}${unit(unitText)}\\ ${arrow}`)}`;
}

// Knöpfe „Lager A | Lager B“: Drehpunkt direkt im Schritt ΣM wechseln (die App hört auf Klicks mit data-pivot)
export function pivotSwitch(names, current) {
  const buttons = names.map((name) => `<button type="button" data-pivot="${escapeHtml(name)}"${name === current ? ' class="on"' : ''} aria-pressed="${name === current}">${tr`Lager ${escapeHtml(name)}`}</button>`).join('');
  return `<div class="pivot-switch" role="group" aria-label="${escapeHtml(t('Drehpunkt wählen'))}">${t('Drehpunkt:')}${buttons}</div>`;
}

// ---------- Seitenangaben ----------
// ref: { book: 'C4' | 'C5' | 'HBT', page: '39' | '38/39' | null, what: 'HEB, S235, Knicken um y', lookup } (sources.js)
// lookup: true – der Wert der Zeile ist selbst gerechnet, die Seite nur zum Nachschlagen (Vergleich im Buch)

export function srcText(ref) {
  const book = ref && BOOKS[ref.book];
  if (!book) return '';
  const text = ref.page ? tr`${book.short} S. ${ref.page}` : book.short;
  return ref.compare ? tr`vgl. ${text}` : text;
}

// Seitenangabe als Nachschlage-Hinweis markieren (gerechneter Wert, die Seite zeigt den Vergleich im Buch)
export const lookupRef = (ref) => (ref ? { ...ref, lookup: true } : ref);
// Seitenangabe nur zum Vergleich, sichtbar „vgl.“: Der Wert der Zeile ist nach Norm gerechnet und liegt etwas neben
// dem gerundeten Tabellenwert (M_Rd, V_Rd nach SIA 263; die Tabelle rundet ab; BeamSmith G-A4)
export const compareRef = (ref) => (ref ? { ...ref, lookup: true, compare: true } : ref);

export function src(ref) {
  const book = ref && BOOKS[ref.book];
  if (!book) return '';
  const title = `${ref.compare ? t('Zum Vergleich (Wert nach SIA 263 gerechnet, die Tabelle ist gerundet): ') : ref.lookup ? t('Zum Nachschlagen (Wert selbst gerechnet): ') : ''}${t(book.title)}${ref.page ? tr`, S. ${ref.page}` : ''}${ref.what ? ` – ${ref.what}` : ''}`;
  return `<span class="sol-src" title="${escapeHtml(title)}">${escapeHtml(srcText(ref))}</span>`;
}

// Formelzeile mit Seitenangabe dahinter (die Angabe gehört zur Zeile, wie „HBT; S. 52“ in der Musterlösung)
export const eqSrc = (source, ref) => `<div class="sol-eq sol-with-src">${tex(source)}${src(ref)}</div>`;
export const givenSrc = (html, ref) => `<p class="sol-note sol-given">${html}${src(ref) ? ` ${src(ref)}` : ''}</p>`;
// Ergebnis, das direkt aus einer Tabelle kommt (k_c aus HBT, Festigkeit ohne Abminderung)
export const resSrc = (source, ref) => `<div class="sol-res sol-with-src">${tex(source)}${src(ref)}</div>`;

// ---------- Erklärmodus ----------

// „Warum?“-Box. paragraphs: HTML-Texte; { app: html } ist ein Absatz, den nur eine App hat (z. B. zu ihrer
// Profilliste) – er sieht gleich aus, die Tests für beide Apps lassen ihn aus (class="why-app")
export function why(summary, paragraphs) {
  const para = (p) => (typeof p === 'object' ? (p.app ? `<p class="why-app">${p.app}</p>` : '') : `<p>${p}</p>`);
  return `<details class="why"><summary><span class="why-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 2a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2z"/><rect x="9" y="19.2" width="6" height="1.6" rx="0.8"/><rect x="10" y="21.6" width="4" height="1.4" rx="0.7"/></svg></span><span>${summary}</span></summary>`
    + `${paragraphs.filter(Boolean).map(para).join('')}</details>`;
}

// ---------- Nachweis: Verhältnis < 1.0 ----------

// Verhältnis mit zwei Stellen; knapp um 1 so viele Stellen, dass weder „1.00 > 1.0“ noch „1.00 ≤ 1.0“ (bei 0.997)
// vorkommt: erfüllt heisst strikt „< 1.0“, „≤“ nur, wenn es auch mit vier Stellen 1.0000 ergibt
export function ratioText(eta) {
  if (!Number.isFinite(eta)) return '–';
  let digits = 2;
  while (digits < 4 && eta > 1 && Number(fixed(eta, digits)) <= 1) digits++;
  while (digits < 4 && eta < 1 && Number(fixed(eta, digits)) >= 1) digits++;
  return fixed(eta, digits);
}

// Widersprechen die gezeigten Zahlen der Nachweiszeile dem Urteil? Widerstand abgerundet, Einwirkung kaufmännisch:
// selten „331.90 / 331.89 … ✓“ (η ≤ 1, Zähler grösser) oder gleiche Zahlen bei η > 1. Dann zeigen proofItem und
// axialProofItems beide mit mehr Stellen (331.895 / 331.896); die Rechnung bleibt (Entscheid vom 22.12.)
export function contradictsVerdict(numText, denText, eta) {
  const [a, b] = [shownNumber(numText), shownNumber(denText)];
  if (![a, b, eta].every(Number.isFinite) || a < 0 || b <= 0) return false;
  return eta <= 1 + 1e-9 ? a > b : a <= b;
}

// TeX der Schlusszeile. item: { label?, num, den, numName, denName, eta? (sonst num/den), digits? (für num/den) }
export function proofTex(item) {
  const eta = Number.isFinite(item.eta) ? item.eta : item.num / item.den;
  const good = eta <= 1 + 1e-9;
  const shown = ratioText(eta);
  const rel = !good ? '>' : Number(shown) >= 1 ? '\\le' : '<';
  const digits = item.digits ?? 1;
  const value = (v) => (typeof v === 'string' ? v : fixed(v, digits));
  const label = item.label ? `\\text{${t(item.label)}:}\\quad ` : '';
  // „≈“, wenn die gezeigte Division das gezeigte Verhältnis nicht ergibt (G-A14: „117.1 / 117.1 = 0.9996“)
  const [numText, denText] = [value(item.num), value(item.den)];
  const calc = shownNumber(numText) / shownNumber(denText);
  const sign = Number.isFinite(calc) ? relation(calc, shown) : '=';
  // „0.50 < 1.0 ✓“ in Klammern: KaTeX bricht nur zwischen den Gleichheitszeichen um, nicht vor „1.0“
  return `${label}\\dfrac{${item.numName}}{${item.denName}} = \\dfrac{${numText}}{${denText}} ${sign} {${underlined(shown)} ${rel} 1.0${checkMark(good)}}`;
}

// Bezeichnung (Biegung, Querkraft …) als Text vor der Formel: so bricht eine lange Zeile auf schmalen
// Bildschirmen zwischen Bezeichnung und Formel um, statt rechts abgeschnitten zu werden
export function proofLine(item) {
  const eta = Number.isFinite(item.eta) ? item.eta : item.num / item.den;
  const label = item.label ? `<span class="sol-proof-label">${escapeHtml(t(item.label))}:</span> ` : '';
  return `<div class="sol-res sol-proof ${eta <= 1 + 1e-9 ? 'ok' : 'bad'}">${label}${tex(proofTex({ ...item, label: '' }))}</div>`;
}

// Letzter Schritt jedes Nachweises. items: eine oder mehrere Zeilen (Biegung, Querkraft, Durchbiegung …; label
// deutsch wie die Titel, übersetzt erst in proofTex/proofLine); extra: weitere HTML-Teile darunter (z. B. ein Hinweis,
// was nicht nachgewiesen ist)
export function proofStep(number, items, extra = '') {
  const list = items.filter(Boolean);
  return step(number, t_('Nachweis'), '', list.map(proofLine).join('') + extra);
}

// ---------- Ergebniskopf der Bemessung (Prozent und Balken nur hier, nicht im Lösungsweg) ----------

// Ausnutzung in Prozent: ganze Zahlen, nur knapp um 100 % mit Nachkommastellen – sonst stünde bei einem
// knapp verfehlten Nachweis „100 %“ neben dem ✕
export function percentText(eta) {
  const v = Math.max(0, eta * 100);
  const off = Math.abs(v - 100);
  return fixed(v, off < 1e-6 ? 0 : off < 0.05 ? 2 : off < 0.5 ? 1 : 0);
}

export function etaBar(eta) {
  if (!Number.isFinite(eta)) return '<span class="d-bar bad"><span style="width:100%"></span></span><strong class="d-eta bad">– %</strong>';
  const pct = Math.max(0, eta * 100);
  const cls = eta > 1 + 1e-9 ? 'bad' : eta > 0.9 ? 'tight' : 'good';
  return `<span class="d-bar ${cls}" title="${tr`Ausnutzung ${percentText(eta)} %`}"><span style="width:${Math.min(100, pct).toFixed(1)}%"></span></span><strong class="d-eta ${cls}">${percentText(eta)} %</strong>`;
}

// state: 'good' | 'warn' (erfüllt, aber nur teilweise geprüft – warn sagt, was: „Nur Knicken geprüft“) | 'bad'.
// verdict ersetzt den Standardtext nur in Sonderfällen (kein Profil in der Liste); eta NaN: ohne Balken.
export function designHead({ title, eta = NaN, state = 'good', warn = '', verdict = '', govern = '', detail = '', bar = true }) {
  const text = verdict || (state === 'bad' ? t('✕ Nachweis nicht erfüllt') : state === 'warn' ? `⚠ ${warn}` : t('✓ Nachweis erfüllt'));
  return `<div class="d-head ${state}"><div class="d-head-title">${title}</div><div class="d-head-eta">${bar ? etaBar(eta) : ''}${govern ? `<span class="d-gov">${govern}</span>` : ''}<span class="d-verdict">${text}</span></div>${detail ? `<div class="d-head-detail">${detail}</div>` : ''}</div>`;
}

// ---------- Gliederung eines Lösungswegs (für die Tests, ohne DOM) ----------

const decodeHtml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const plainText = (html) => decodeHtml(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// TeX-Quelltext einer Formel: aus der KaTeX-Annotation (Browser) bzw. aus <code> (ohne KaTeX, z. B. in Node)
// (eine an „,\qquad“ geteilte Zeile hat mehrere Annotationen: wieder zusammensetzen)
function texSource(html) {
  const parts = [...html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)].map((m) => decodeHtml(m[1]));
  if (parts.length) return parts.join('\\qquad ');
  const m = html.match(/<code>([\s\S]*?)<\/code>/);
  return m ? decodeHtml(m[1]) : '';
}

// Schritte (Nummer, Titel ohne Untertitel, shown = Zeilen, die auch im Prüfungsmodus stehen: Formeln, Ergebnisse,
// Angaben), ob der letzte „Nachweis“ heisst und seine Nachweiszeilen:
// { steps: [{ number, title, shown }], endsWithProof, proofLines, proofs: [{ ok, label, value, rel: '<' | '≤' | '>' }] }
export function stepOutline(html) {
  const steps = [];
  const bodies = [];
  const re = /<section class="sol-step[^"]*"[^>]*>\s*<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/section>/g;
  let m;
  while ((m = re.exec(String(html)))) {
    let head = m[1].replace(/<span class="sol-chev"[^>]*><\/span>/g, '');
    const num = head.match(/<span class="sol-num">([^<]*)<\/span>/);
    head = head.replace(/<span class="sol-num">[^<]*<\/span>/, '');
    const hintAt = head.indexOf('<span class="sol-hint">');
    const title = plainText(hintAt >= 0 ? head.slice(0, hintAt) : head);
    const shown = (m[2].match(/class="(sol-eq|sol-res|sol-note sol-given)[ "]/g) || []).length;
    steps.push({ number: num && /^\d+$/.test(num[1].trim()) ? Number(num[1]) : null, title, shown });
    bodies.push(m[2]);
  }
  const endsWithProof = steps.length > 0 && steps[steps.length - 1].title === t('Nachweis');
  const proofs = [];
  if (endsWithProof) {
    const parts = bodies[bodies.length - 1].split('<div class="sol-res sol-proof ').slice(1);
    for (const part of parts) {
      const source = texSource(part);
      const cmp = source.match(/\\underline\{\\underline\{([^{}]*)\}\}\s*(<|>|\\le)\s*1\.0/);
      const label = part.match(/<span class="sol-proof-label">([^<]*):<\/span>/) || source.match(/^\\text\{([^}]*):\}/);
      proofs.push({ ok: part.startsWith('ok'), label: label ? label[1] : '', value: cmp ? cmp[1] : '', rel: cmp ? (cmp[2] === '\\le' ? '≤' : cmp[2]) : '' });
    }
  }
  return { steps, endsWithProof, proofLines: proofs.length, proofs };
}

// Prüft die Form eines Nachweises: Nummern 1 … n lückenlos, jeder Schritt zeigt auch im Prüfungsmodus etwas,
// letzter Schritt „Nachweis“ mit mindestens einer Zeile, „< 1.0“ (bzw. „≤“ bei genau 1.00) passt zu erfüllt,
// „> 1.0“ zu nicht erfüllt. good: Ergebnis des Nachweises (true/false), null = nicht prüfen. Liefert die Fehler
// als Text (leer = in Ordnung).
export function outlineErrors(outline, good = null) {
  const errors = [];
  const numbers = outline.steps.map((s) => s.number);
  if (!numbers.length) errors.push('keine Schritte');
  numbers.forEach((n, i) => { if (n !== i + 1) errors.push(`Schritt ${i + 1} hat die Nummer ${n === null ? '(keine)' : n}`); });
  outline.steps.filter((s) => !s.shown).forEach((s) => errors.push(`Schritt ${s.number} „${s.title}“ ist im Prüfungsmodus leer`));
  if (!outline.endsWithProof) errors.push(`letzter Schritt heisst „${numbers.length ? outline.steps[outline.steps.length - 1].title : ''}“ statt „Nachweis“`);
  else if (!outline.proofLines) errors.push('Nachweis ohne Zeile');
  for (const p of outline.proofs) {
    if (!p.rel) errors.push(`Nachweiszeile ${p.label || ''} ohne Vergleich mit 1.0`);
    else if ((p.rel === '>') === p.ok) errors.push(`Nachweiszeile ${p.label || ''}: „${p.rel} 1.0“ passt nicht zu ${p.ok ? 'erfüllt' : 'nicht erfüllt'}`);
  }
  if (good !== null && outline.proofs.length && outline.proofs.every((p) => p.ok) !== good) {
    errors.push(`Nachweiszeilen ${outline.proofs.every((p) => p.ok) ? 'alle erfüllt' : 'nicht alle erfüllt'}, Ergebnis aber ${good ? 'erfüllt' : 'nicht erfüllt'}`);
  }
  return errors;
}
