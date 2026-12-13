// Begriffe der Bemessung in einfachen Worten (Erklärmodus „Erklärt“), gleich in StatiCulator Web und BeamSmith Web.
// Die Formelzeichen werden aus dem TeX-Quelltext der gerenderten Formeln (KaTeX-Annotation) erkannt;
// jeder Begriff erscheint nur beim ersten Schritt, in dem er vorkommt. Zeichen, die nur in einer App vorkommen
// (z. B. R_k in BeamSmith, A_E und N_t,Rd in StatiCulator), stören die andere nicht: Sie werden dort nie gefunden.
// Sprache: text ist auf Modulebene nur markiert (t_) und wird erst in termsBox übersetzt; sym (Formel-HTML) und die
// regulären Ausdrücke bleiben (seen merkt sich sym, unabhängig von der Sprache). en: angezeigtes Zeichen auf Englisch,
// wo der Index übersetzt ist (erf → req, zul → lim, steps.js subReq/subLim).
// Dasselbe Wörterbuch liefert die Erklärung beim Überfahren und Antippen der Formelzeichen (shared/term-tips.js).
// keys: Zeichen, wie sie in der gerenderten Formel stehen („M_Rd“, „f_c,0,d“, auch RegExp wie /^[A-H]_[xz]$/), wenn
// sie sich nicht aus sym ablesen lassen (term-tips.js termKeys). Andere Apps (Fachwerker, TrigoBro, Grundbauer)
// geben eigene Listen im selben Aufbau mit; ihr text darf { de, en } sein statt eines Textes für t().
import { t, t_, isEnglish } from './i18n.js';

export const TERMS = [
  // Statik: Gleichgewicht, Lagerkräfte, Schnittgrössen (Lösungsweg der Lagerkräfte)
  { re: /\\Sigma\s*H/, sym: 'ΣH = 0', keys: ['ΣH'], text: t_('Gleichgewicht in waagrechter Richtung: Alle Kräfte nach rechts minus alle Kräfte nach links ergeben null – der Körper verschiebt sich nicht zur Seite.') },
  { re: /\\Sigma\s*V/, sym: 'ΣV = 0', keys: ['ΣV'], text: t_('Gleichgewicht in senkrechter Richtung: Alle Kräfte nach oben minus alle Kräfte nach unten ergeben null – der Körper hebt nicht ab und sinkt nicht ein.') },
  { re: /\\Sigma\s*M/, sym: 'ΣM = 0', keys: ['ΣM'], text: t_('Momentengleichgewicht um einen Drehpunkt (DP, in Klammern am Index): Jede Kraft mal ihr Hebelarm, alle zusammen ergeben null – der Körper dreht sich nicht. ↻ im Uhrzeigersinn positiv.') },
  { re: /(^|[^A-Za-z\\])[A-H]_\{?[xz]\}?(?![A-Za-z])/, sym: 'A<sub>x</sub>, A<sub>z</sub>', keys: [/^[A-H]_[xz]$/], text: t_('Lagerkräfte: die Kräfte, mit denen die Lager den Träger halten. Der Buchstabe nennt das Lager, Index x waagrecht, z senkrecht.') },
  { re: /(^|[^A-Za-z\\])[Fq]_\{\d/, sym: 'F<sub>1</sub>, q<sub>1</sub>', keys: [/^[Fq]_\d+$/], text: t_('Lasten aus der Aufgabe: F ist eine Einzellast in kN, q eine Streckenlast in kN/m; die Zahl nummeriert sie wie in der Skizze.') },
  { re: /(^|[^A-Za-z\\])n = r/, sym: 'n', keys: ['n'], text: t_('Grad der statischen Unbestimmtheit: so viele Unbekannte mehr, als die zwei Gleichgewichtsbedingungen ΣV und ΣM liefern.') },
  { re: /\(r = \d|(^|[^A-Za-z\\])n = r/, sym: 'r', keys: ['r'], text: t_('Anzahl der unbekannten Lagerkräfte und Einspannmomente.') },
  { re: /\\mathcal\{[LR]\}/, sym: 'ℒ, ℛ', keys: [/^[ℒℛ](_\d+)?$/], text: t_('Belastungsglieder: Kennwert der Lasten eines Feldes, gerechnet am Feld als einfacher Balken – ℒ fürs linke, ℛ fürs rechte Feldende. Sie stehen rechts in der Dreimomentengleichung.') },
  { re: /(^|[^A-Za-z\\])l_\{?\d/, sym: 'l<sub>1</sub>, l<sub>2</sub>', keys: [/^l_\d+$/, /^l_i(\+1)?$/], text: t_('Spannweite eines Feldes von Lager zu Lager; die Zahl nummeriert die Felder von links.') },
  { re: /M_\{?[A-H]\}?(?![A-Za-z])|M_\{?i/, sym: 'M<sub>A</sub>, M<sub>B</sub>', keys: [/^M_[A-H]$/, /^M_i([+−-]1)?$/], text: t_('Moment über einem Lager (Stützmoment) oder an einer Einspannung. Negativ heisst: Zug oben.') },
  { re: /(^|[^A-Za-z\\])[A-H]_0/, sym: 'A<sub>0</sub>, B<sub>0</sub>', keys: [/^[A-H]_0$/], text: t_('Lagerkräfte des Feldes als einfacher Balken, noch ohne den Anteil der Stützmomente.') },
  { re: /V_\{\d+,[A-H]\}/, sym: 'V<sub>1,A</sub>', keys: [/^V_\d+,[A-H]$/], text: t_('Querkraft im Feld 1 direkt am Lager A: Lagerkraft des einfachen Balkens, korrigiert um den Anteil aus den Stützmomenten.') },
  { re: /M_\{\\m(ax|in)\}/, sym: 'M<sub>max</sub>, M<sub>min</sub>', text: t_('Grösstes und kleinstes Biegemoment im Träger. Positiv heisst Zug unten (meist im Feld), negativ Zug oben (über einem Innenlager, am Kragarm oder an einer Einspannung).') },
  { re: /V_\{\\m(ax|in)\}/, sym: 'V<sub>max</sub>, V<sub>min</sub>', text: t_('Grösste und kleinste Querkraft, meist direkt neben einem Lager. Positiv heisst: Die Kräfte links vom Schnitt zeigen nach oben.') },
  { re: /w_\{\\max\}/, sym: 'w<sub>max</sub>', text: t_('Grösste Durchbiegung des Trägers, positiv nach unten.') },
  // Einwirkungen
  { re: /(^|[^A-Za-z\\])M_d(?![A-Za-z{])/, sym: 'M<sub>d</sub>', text: t_('Bemessungsmoment: das grösste Biegemoment aus den Lasten, schon mit Lastbeiwerten. Index d = „design“, Bemessungswert.') },
  { re: /(^|[^A-Za-z\\])V_d(?![A-Za-z{])/, sym: 'V<sub>d</sub>', text: t_('Bemessungsquerkraft: die grösste Querkraft mit Lastbeiwerten, meist direkt am Lager.') },
  { re: /(^|[^A-Za-z\\])N_d(?![A-Za-z{])/, sym: 'N<sub>d</sub>', text: t_('Bemessungs-Normalkraft: die Kraft längs des Stabs (Druck in der Stütze, Zug im Hänger), mit Lastbeiwerten.') },
  { re: /\\gamma_F/, sym: 'γ<sub>F</sub>', text: t_('Lastbeiwert: macht aus der charakteristischen Last den Bemessungswert (ständig 1.35, Nutzlast 1.5).') },
  { re: /R_k/, sym: 'R<sub>k</sub>', text: t_('Lagerkraft des gewählten Lagers aus der Berechnung oben (charakteristisch, nach oben positiv).') },
  { re: /g_k|q_k/, sym: 'g<sub>k</sub>, q<sub>k</sub>', text: t_('Ständige Last (Eigengewicht, Aufbau) und Nutzlast, charakteristisch – also ohne Lastbeiwert –: als Streckenlast in kN/m, als Flächenlast in kN/m².') },
  { re: /A_E/, sym: 'A<sub>E</sub>', text: t_('Einzugsfläche: der Teil der Decke, dessen Last die Stütze trägt.') },
  { re: /(^|[^A-Za-z\\])q_d/, sym: 'q<sub>d</sub>', text: t_('Bemessungslast pro Meter Träger (mit Lastbeiwerten), in kN/m.') },
  // Knicklänge
  { re: /L_\{K/, sym: 'L<sub>K</sub>', text: t_('Knicklänge: Länge einer halben Sinuswelle der Knickfigur, L<sub>K</sub> = β · L. Sie hängt davon ab, wie die Enden gehalten sind.') },
  { re: /\\beta(?![_a-z])|\\beta_z/, sym: 'β', keys: ['β', 'β_y', 'β_z'], text: t_('Knicklängenbeiwert aus dem Eulerfall: Fall 1 (eingespannt – frei) β = 2, Fall 2 (gelenkig – gelenkig) β = 1, Fall 3 (eingespannt – gelenkig) β = 0.7, Fall 4 (beidseitig eingespannt) β = 0.5.') },
  // Stahl: Biegung und Schub
  { re: /f_y(?![A-Za-z{])/, sym: 'f<sub>y</sub>', text: t_('Fliessgrenze des Stahls: ab dieser Spannung beginnt er zu fliessen (S235: 235 N/mm² = 23.5 kN/cm²).') },
  { re: /\\gamma_\{M1\}/, sym: 'γ<sub>M1</sub>', text: t_('Widerstandsbeiwert = 1.05 (SIA 263): die Sicherheit auf der Seite des Materials. Durch ihn wird geteilt.') },
  { re: /W_\{pl,[yz]/, sym: 'W<sub>pl</sub>', text: t_('Plastisches Widerstandsmoment um die Biegeachse (y stark, z schwach): wie viel Biegung der Querschnitt aufnimmt, wenn er ganz durchfliessen darf. Steht in der Profiltabelle, in cm³ (Index tot: alle Profile zusammen).') },
  { re: /W_\{el,[yz]/, sym: 'W<sub>el</sub>', text: t_('Elastisches Widerstandsmoment: nur die äusserste Faser erreicht f<sub>y</sub>. Etwas kleiner als W<sub>pl</sub>, Profiltabelle in cm³.') },
  { re: /\\bar\{W\}_/, sym: 'W̄<sub>y</sub>', text: t_('Widerstandsmoment auf die Flanschmitte, I<sub>y</sub> / ((h − t<sub>f</sub>)/2): für Doppel-T-Profile der Querschnittsklasse 3 wie in SIA 263 (in C5 eine eigene Spalte), etwas grösser als W<sub>el,y</sub>.') },
  { re: /,(erf|req)\}|_\{(erf|req)\}/, sym: 'erf', en: 'req', text: t_('Index „erforderlich“: so gross muss der Wert mindestens sein, damit der Nachweis aufgeht.') },
  { re: /M_\{Rd\}/, sym: 'M<sub>Rd</sub>', text: t_('Biegewiderstand: so viel Moment hält der Querschnitt aus. R = „resistance“ (Widerstand), d = Bemessungswert. Nachweis: M<sub>d</sub> ≤ M<sub>Rd</sub>.') },
  { re: /A_\{?v/, sym: 'A<sub>v</sub>', text: t_('Schubfläche: der Teil des Querschnitts, der die Querkraft trägt – beim I-Profil vor allem der Steg.') },
  { re: /V_\{Rd\}/, sym: 'V<sub>Rd</sub>', text: t_('Querkraftwiderstand: so viel Querkraft hält der Querschnitt aus. Nachweis: V<sub>d</sub> ≤ V<sub>Rd</sub>.') },
  // Steifigkeit, Durchbiegung
  { re: /E \\cdot I|E_\{0,mean\}/, sym: 'E · I', text: t_('Biegesteifigkeit: E-Modul (wie steif das Material ist) mal Trägheitsmoment I (wie weit das Material von der Achse weg liegt). Je grösser, desto weniger biegt sich der Träger durch.') },
  { re: /w_\{\\text|w_\{(zul|lim)\}/, sym: 'w, w<sub>zul</sub>', en: 'w, w<sub>lim</sub>', text: t_('Durchbiegung und zulässige Durchbiegung (Spannweite des Feldes geteilt durch die Grenze, z. B. l/400; am Kragarm 2 · c / 400).') },
  { re: /l_V|l_M|l_\{\\max\}/, sym: 'l<sub>V</sub>, l<sub>M</sub>', text: t_('Grösste Spannweite, bei der gerade noch der Schub (V) bzw. die Biegung (M) aufgeht.') },
  // Querschnitt, Knicken (Stahl und Holz)
  // A allein (nicht als Index wie z_{A} oder A_z – das ist das Lager A)
  { re: /(^|[\s(=]|(?<!_)\{)A(?=\s|=|\}|$)/, sym: 'A', text: t_('Querschnittsfläche.') },
  { re: /(^|[^A-Za-z\\])I_[yz](?![A-Za-z])|I_\{[yz]/, sym: 'I<sub>y</sub>, I<sub>z</sub>', text: t_('Flächenträgheitsmoment um y bzw. z: wie weit das Material von der Achse weg liegt. Mit E ergibt es die Biegesteifigkeit EI.') },
  { re: /(^|[^A-Za-z\\])i_[yz]|(^|[^A-Za-z\\])i\s*=/, sym: 'i', keys: ['i', 'i_y', 'i_z'], text: t_('Trägheitsradius i = √(I/A): wie weit das Material im Mittel von der Achse entfernt ist. Kleines i = knickt leicht.') },
  { re: /N_\{cr/, sym: 'N<sub>cr</sub>', text: t_('Ideale Euler-Knicklast eines vollkommen geraden Stabs: π² · E · I / L<sub>K</sub>².') },
  { re: /\\lambda_\{K/, sym: 'λ<sub>K</sub>', text: t_('Schlankheit = L<sub>K</sub> / i: lange, dünne Stützen haben ein grosses λ<sub>K</sub> und knicken eher.') },
  { re: /\\lambda_E/, sym: 'λ<sub>E</sub>', text: t_('Euler-Schlankheit π · √(E / f<sub>y</sub>): bei dieser Schlankheit wäre die Knickspannung gerade gleich f<sub>y</sub> (S235: 93.9).') },
  { re: /\\bar\{\\lambda\}_\{?p/, sym: 'λ̄<sub>p</sub>', text: t_('Plattenschlankheit eines Blechs (Querschnittsklasse 4): c/t im Verhältnis zur Beulgrenze 28.4 · ε · √k<sub>σ</sub>. Über 0.673 (Innenteil) bzw. 0.748 (Flansch) beult das Blech.') },
  { re: /\\rho/, sym: 'ρ', text: t_('Abminderung für das örtliche Beulen eines Blechs: der Anteil der Breite c, der noch trägt (b<sub>eff</sub> = ρ · c).') },
  { re: /A_\{eff\}/, sym: 'A<sub>eff</sub>', text: t_('Wirksame Fläche bei Querschnittsklasse 4: die Fläche ohne die ausgebeulten Blechteile (EN 1993-1-5).') },
  { re: /\\bar\{\\lambda\}_\{K/, sym: 'λ̄<sub>K</sub>', text: t_('Bezogene Schlankheit λ<sub>K</sub> / λ<sub>E</sub>: unter 0.2 knickt nichts, um 1 sind Knicken und Fliessen gleich wichtig.') },
  { re: /\\alpha_K/, sym: 'α<sub>K</sub>', text: t_('Imperfektionsbeiwert der Knickspannungskurve (a 0.21, b 0.34, c 0.49, d 0.76): berücksichtigt, dass echte Stützen nie ganz gerade sind.') },
  { re: /\\Phi_\{K/, sym: 'Φ<sub>K</sub>', text: t_('Hilfswert, um χ<sub>K</sub> auszurechnen.') },
  { re: /\\chi_\{K/, sym: 'χ<sub>K</sub>', text: t_('Abminderungsfaktor fürs Knicken (zwischen 0 und 1): der Anteil der vollen Tragkraft A · f<sub>y</sub>, der wegen des Knickens übrig bleibt.') },
  { re: /N_\{t,Rd/, sym: 'N<sub>t,Rd</sub>', text: t_('Zugwiderstand: so viel Zugkraft hält der Stab aus. Nachweis: N<sub>d</sub> ≤ N<sub>t,Rd</sub>.') },
  { re: /f_\{t,0,d\}/, sym: 'f<sub>t,0,d</sub>', text: t_('Zugfestigkeit des Holzes längs zur Faser (Bemessungswert).') },
  { re: /N_\{K,Rd/, sym: 'N<sub>K,Rd</sub>', text: t_('Knickwiderstand: so viel Druckkraft hält die Stütze, bevor sie seitlich ausknickt. Nachweis: N<sub>d</sub> ≤ N<sub>K,Rd</sub>.') },
  // Holz
  { re: /f_\{m,d\}/, sym: 'f<sub>m,d</sub>', text: t_('Biegefestigkeit des Holzes, Bemessungswert f<sub>m,k</sub> / γ<sub>M</sub> (EN 338 / EN 14080, Sicherheit schon drin); in den Holzbautabellen zum Vergleich nachschlagen.') },
  { re: /f_\{v,d\}/, sym: 'f<sub>v,d</sub>', text: t_('Schubfestigkeit des Holzes (Bemessungswert, Festwert SIA 265 wie im Skript).') },
  { re: /\\eta_w|\\eta_t/, sym: 'η<sub>w</sub>, η<sub>t</sub>', keys: ['η_w', 'η_t'], text: t_('Feuchtebeiwert: geschützt 1.0, teilweise geschützt oder bewittert 0.8, direkt bewittert oder feucht 0.6 – nasses Holz ist schwächer. η<sub>t</sub>: Einwirkungsdauer, allgemein 1.0.') },
  { re: /h_M|h_V/, sym: 'h<sub>M</sub>, h<sub>V</sub>', text: t_('Nötige Höhe aus der Biegung (M) bzw. aus dem Schub (V). Die grössere zählt, dann aufrunden.') },
  { re: /W_[yz](?![A-Za-z])/, sym: 'W<sub>y</sub>', text: t_('Widerstandsmoment des Rechtecks = b · h² / 6: die Höhe zählt im Quadrat, darum stellt man Balken hochkant.') },
  { re: /\\sigma_\{m,d\}/, sym: 'σ<sub>m,d</sub>', text: t_('Biegespannung am oberen und unteren Rand = M<sub>d</sub> / W.') },
  { re: /\\tau_d/, sym: 'τ<sub>d</sub>', text: t_('Schubspannung in der Mitte des Querschnitts (dort am grössten).') },
  { re: /\\sigma_\{c,90/, sym: 'σ<sub>c,90,d</sub>', text: t_('Querdruckspannung: Druck quer zur Faser auf der Auflagerfläche b · l<sub>A</sub>.') },
  { re: /f_\{c,90,d\}/, sym: 'f<sub>c,90,d</sub>', text: t_('Querdruckfestigkeit: wie viel Druck quer zur Faser das Holz aushält – viel weniger als längs zur Faser.') },
  { re: /l_\{?A/, sym: 'l<sub>A</sub>', text: t_('Auflagerlänge: wie lang der Balken auf dem Lager aufliegt.') },
  { re: /f_\{c,0,d/, sym: 'f<sub>c,0,d</sub>', text: t_('Druckfestigkeit längs zur Faser, Bemessungswert f<sub>c,0,k</sub> / γ<sub>M</sub> (EN 338 / EN 14080); in den Holzbautabellen zum Vergleich nachschlagen.') },
  { re: /\\lambda(?:_[yz])?\s*=/, sym: 'λ', keys: ['λ', 'λ_y', 'λ_z'], text: t_('Schlankheit beim Holz = L<sub>K</sub> / i, beide in mm. Grenze für Holzstützen: 150 (Windverbände 200).') },
  { re: /\\lambda_\{rel|\\lambda_0/, sym: 'λ<sub>rel</sub>', text: t_('Bezogene Schlankheit beim Holz: λ / λ<sub>0</sub> mit λ<sub>0</sub> = 57 (Vollholz) bzw. 60 (Brettschichtholz), wie an der Bauschule üblich.') },
  { re: /\\beta_c/, sym: 'β<sub>c</sub>', text: t_('Imperfektionsbeiwert Holz: 0.2 Vollholz, 0.1 Brettschichtholz (aus verleimten Lamellen, daher gerader und gleichmässiger).') },
  { re: /k_\{?c/, sym: 'k<sub>c</sub>', text: t_('Knickbeiwert beim Holz (zwischen 0 und 1), wie χ<sub>K</sub> beim Stahl: so viel der Druckfestigkeit bleibt wegen des Knickens.') },
  { re: /\\eta(?![_a-z])/, sym: 'η', text: t_('Ausnutzung: Einwirkung geteilt durch Widerstand. Bis 100 % ist der Nachweis erfüllt.') },
];

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');

// TeX-Quelltext aller Formeln eines Schritts (KaTeX legt ihn als Annotation ab)
function texOf(html) {
  const parts = [];
  const re = /<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g;
  let m;
  while ((m = re.exec(html))) parts.push(decode(m[1]));
  parts.push(...givenTex(html));
  // Text in \text{…} (z. B. „Lager A“, Einheiten) ist kein Formelzeichen: Inhalt weglassen
  return parts.join('\n').replace(/\\text\{[^}]*\}/g, '\\text{}');
}

// Angaben (given, bleiben in der Stufe „Prüfung“) stehen als HTML da, z. B. „η<sub>w</sub> = 0.8“ oder
// „f<sub>c,90,d</sub> = 1.80 N/mm²“: ihre Formelzeichen mit Index wie TeX lesen (η<sub>w</sub> → \eta_w,
// f<sub>c,90,d</sub> → f_{c,90,d}). Nur diese Zeichen, nicht der übrige Text („Lager A“ ist kein Formelzeichen A).
const GREEK = { η: '\\eta', γ: '\\gamma', σ: '\\sigma', λ: '\\lambda', χ: '\\chi', τ: '\\tau', ρ: '\\rho', β: '\\beta', α: '\\alpha', Φ: '\\Phi' };
function givenTex(html) {
  const out = [];
  const re = /<p class="sol-note sol-given">([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html))) {
    for (const s of m[1].matchAll(/([A-Za-zηγσλχτρβαΦ])<sub>([^<]+)<\/sub>/g)) {
      const sub = decode(s[2]);
      out.push(`${GREEK[s[1]] || s[1]}_${sub.length > 1 ? `{${sub}}` : sub}`);
    }
  }
  return out.length ? [out.join(' ; ')] : [];
}

// Text eines Begriffs in der gültigen Sprache: t_-markiert (gemeinsames Wörterbuch) oder { de, en } (Listen der Apps)
export function termText(term) {
  const text = term.text;
  if (text && typeof text === 'object') return isEnglish() && text.en ? text.en : text.de;
  return t(text);
}

// Angezeigtes Zeichen (HTML) in der gültigen Sprache
export const termSym = (term) => (isEnglish() && term.en ? term.en : term.sym);

// Begriffe, die in einem TeX-Quelltext vorkommen (Reihenfolge wie im Text); Inhalt von \text{…} zählt nicht
export function texTerms(source, terms = TERMS) {
  const tex = String(source).replace(/\\text\{[^}]*\}/g, '\\text{}');
  const found = [];
  for (const term of terms) {
    const m = term.re.exec(tex);
    if (m) found.push({ term, at: m.index });
  }
  return found.sort((a, b) => a.at - b.at).map((x) => x.term);
}

// Neue Begriffe dieses Schritts (in der Reihenfolge, in der sie vorkommen); seen merkt sich die schon erklärten.
// terms: Liste der App (Fachwerker, TrigoBro, Grundbauer), sonst die gemeinsame
export function termsBox(html, seen, terms = TERMS) {
  const source = texOf(html);
  if (!source) return '';
  const found = texTerms(source, terms).filter((term) => !seen.has(term.sym));
  if (!found.length) return '';
  for (const term of found) seen.add(term.sym);
  return termsBoxOf(found);
}

// Kasten „Begriffe“ für eine feste Liste (z. B. η im Nachweis-Schritt, shared/explain.js)
export function termsBoxOf(found) {
  if (!found.length) return '';
  const items = found.map((term) => `<div><dt>${termSym(term)}</dt><dd>${termText(term)}</dd></div>`).join('');
  return `<div class="d-terms"><div class="d-terms-title"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM6.5 19H18v-2H6.5a.5.5 0 0 0 0 1z" fill="currentColor"/></svg>${t('Begriffe')}</div><dl>${items}</dl></div>`;
}
