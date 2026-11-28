// Begriffe der Bemessung in einfachen Worten (Erklärmodus „Schritt für Schritt“).
// Die Formelzeichen werden aus dem TeX-Quelltext der gerenderten Formeln (KaTeX-Annotation) erkannt;
// jeder Begriff erscheint nur beim ersten Schritt, in dem er vorkommt.
// Formelzeichen wie im Unterricht und in StatiCulator Web (N_d, N_K,Rd, L_K, β, χ_K …); gerechnet wird wie in
// der Desktop-App BeamSmith (im M_R/M_d-Nachweis steht γ_M1 auf der Lastseite).

const TERMS = [
  // Träger: Einwirkung
  { re: /M_\{max\}/, sym: 'M<sub>max</sub>', text: 'Grösstes Biegemoment (Betrag) aus der Berechnung oben, mit den eingegebenen, charakteristischen Lasten.' },
  { re: /M_\{max,p\}/, sym: 'M<sub>max,p</sub>', text: 'M<sub>max</sub> für dieses Profil neu gerechnet: mit seinem Eigengewicht g<sub>k</sub> als Streckenlast und seiner Biegesteifigkeit EI.' },
  { re: /\\gamma_F/, sym: 'γ<sub>F</sub>', text: 'Lastfaktor (1.5): macht aus der charakteristischen Grösse den Bemessungswert.' },
  { re: /\\gamma_\{M1\}/, sym: 'γ<sub>M1</sub>', text: 'Widerstandsbeiwert von Stahl (1.05, SIA 263): die Sicherheit auf der Seite des Materials. Im M<sub>R</sub>/M<sub>d</sub>-Nachweis steht er auf der Lastseite.' },
  { re: /(^|[^A-Za-z\\])M_d(?![A-Za-z{])/, sym: 'M<sub>d</sub>', text: 'Bemessungsmoment: |M<sub>max</sub>| · γ<sub>F</sub>, d = Bemessungswert. Im M<sub>R</sub>/M<sub>d</sub>-Nachweis zusätzlich · γ<sub>M1</sub>; verglichen wird dann mit dem vollen Widerstand M<sub>R</sub>.' },
  // Träger: Widerstand
  { re: /(^|[^A-Za-z\\])M_R(?![A-Za-z])|M_\{R,tot\}/, sym: 'M<sub>R</sub>', text: 'Momentenwiderstand W · f<sub>y</sub> ohne Widerstandsbeiwert (der steckt im M<sub>d</sub>). tot = alle Profile zusammen.' },
  { re: /M_\{Rd(,tot)?\}|M_\{Rd,(el|pl)/, sym: 'M<sub>Rd</sub>', text: 'Bemessungswert des Momentenwiderstands: so viel Moment hält der Querschnitt aus. R = „resistance“ (Widerstand).' },
  { re: /W_\{el,[yz]\}/, sym: 'W<sub>el</sub>', text: 'Elastisches Widerstandsmoment um die gewählte Achse: Nur die äusserste Faser erreicht die Fliessgrenze. Beim Stahl aus der Profiltabelle, beim Holz b · h² / 6.' },
  { re: /W_\{pl,[yz]\}/, sym: 'W<sub>pl</sub>', text: 'Plastisches Widerstandsmoment (der ganze Querschnitt fliesst). BeamSmith nimmt es nur, wenn kein elastisches vorhanden ist.' },
  { re: /(^|[^A-Za-z\\{])W_[yz](?![A-Za-z])|W_\{[yz]\}/, sym: 'W<sub>y</sub>, W<sub>z</sub>', text: 'Widerstandsmoment des Rechtecks: b · h² / 6 um y. Die Höhe zählt im Quadrat, darum stellt man Balken hochkant.' },
  { re: /W_\{[^}]*erf/, sym: 'W<sub>erf</sub>', text: 'Erforderliches Widerstandsmoment: so gross muss W mindestens sein, damit der Nachweis aufgeht (erf = „erforderlich“).' },
  { re: /f_y(?![A-Za-z{])/, sym: 'f<sub>y</sub>', text: 'Fliessgrenze des Stahls (S235: 235 N/mm²). Profile ohne eigene Güte rechnen mit der gewählten, bei „Alle“ mit S355 (Anzeige S355*).' },
  { re: /f_\{m,k\}/, sym: 'f<sub>m,k</sub>', text: 'Charakteristische Biegefestigkeit der Holzklasse (die Zahl im Namen: C24 → 24 N/mm²).' },
  { re: /f_\{m,d\}(?!,)/, sym: 'f<sub>m,d</sub>', text: 'Bemessungswert der Biegefestigkeit nach SIA 265 (Sicherheit schon drin).' },
  { re: /f_\{m,d,eff\}/, sym: 'f<sub>m,d,eff</sub>', text: 'Wirksame Biegefestigkeit: f<sub>m,d</sub> mal k<sub>h</sub> bzw. k<sub>sys</sub> (nur Brettschichtholz).' },
  { re: /k_h(?![A-Za-z])/, sym: 'k<sub>h</sub>', text: 'Höhenbeiwert für Brettschichtholz (Biegung um y, h &lt; 600 mm): niedrige Träger sind etwas fester, höchstens 1.1.' },
  { re: /k_\{sys\}|n_\{lam\}/, sym: 'k<sub>sys</sub>', text: 'Systembeiwert bei Biegung um z: Die Lamellen zu 40 mm (n<sub>lam</sub> = h / 40) tragen gemeinsam, höchstens 1.2.' },
  { re: /E_\{0,mean\}/, sym: 'E<sub>0,mean</sub>', text: 'Mittlerer E-Modul des Holzes längs zur Faser: wie steif das Holz ist (für EI und N<sub>cr</sub>).' },
  { re: /g_k|g_\{k/, sym: 'g<sub>k</sub>', text: 'Eigengewicht des Profils pro Meter, charakteristisch (Stahl: Masse · 9.81 / 1000).' },
  { re: /\\gamma_g/, sym: 'γ<sub>g</sub>', text: 'Raumlast des Holzes: 5 kN/m³ (Laubholz D30: 7.5 kN/m³).' },
  // Querschnitt
  { re: /(^|[\s(=]|(?<!_)\{)A(?=\s|=|\}|$)/, sym: 'A', text: 'Querschnittsfläche.' },
  { re: /(^|[^A-Za-z\\])I_[yz](?![A-Za-z])|I_\{[yz]/, sym: 'I<sub>y</sub>, I<sub>z</sub>', text: 'Flächenträgheitsmoment um y bzw. z: wie weit das Material von der Achse weg liegt. Mit E ergibt es die Biegesteifigkeit EI.' },
  // Stütze
  { re: /(^|[^A-Za-z\\])N_d(?![A-Za-z{])/, sym: 'N<sub>d</sub>', text: 'Bemessungs-Druckkraft in der Stütze.' },
  { re: /R_k/, sym: 'R<sub>k</sub>', text: 'Auflagerkraft des gewählten Lagers aus der Berechnung oben (charakteristisch, nach oben positiv).' },
  { re: /L_\{K/, sym: 'L<sub>K</sub>', text: 'Wirksame Knicklänge: Länge einer halben Sinuswelle der Knickfigur, L<sub>K</sub> = β · L.' },
  { re: /\\beta(?![_a-z])/, sym: 'β', text: 'Knicklängenbeiwert aus dem Eulerfall: Fall 1 (eingespannt – frei) 2, Fall 2 (gelenkig – gelenkig) 1, Fall 3 (eingespannt – gelenkig) 0.7, Fall 4 (beidseitig eingespannt) 0.5.' },
  { re: /(^|[^A-Za-z\\])i_[yz]/, sym: 'i', text: 'Trägheitsradius i = √(I/A): wie weit das Material im Mittel von der Achse entfernt ist. Kleines i = knickt leicht.' },
  { re: /N_\{cr/, sym: 'N<sub>cr</sub>', text: 'Ideale Euler-Knicklast eines vollkommen geraden Stabs: π² · E · I / L<sub>K</sub>².' },
  { re: /\\lambda_\{K/, sym: 'λ<sub>K</sub>', text: 'Schlankheit = L<sub>K</sub> / i: lange, dünne Stützen haben ein grosses λ<sub>K</sub> und knicken eher.' },
  { re: /\\lambda_E/, sym: 'λ<sub>E</sub>', text: 'Euler-Schlankheit π · √(E / f<sub>y</sub>): bei dieser Schlankheit wäre die Knickspannung gerade gleich f<sub>y</sub> (S235: 93.9).' },
  { re: /\\bar\{\\lambda\}/, sym: 'λ̄<sub>K</sub>', text: 'Bezogene Schlankheit λ<sub>K</sub> / λ<sub>E</sub>: unter 0.2 knickt nichts, um 1 sind Knicken und Fliessen gleich wichtig.' },
  { re: /\\alpha/, sym: 'α<sub>K</sub>', text: 'Imperfektionsbeiwert der Knickkurve (a 0.21, b 0.34, c 0.49, d 0.76): echte Stützen sind nie ganz gerade.' },
  { re: /\\Phi/, sym: 'Φ<sub>K</sub>', text: 'Hilfswert, um χ<sub>K</sub> auszurechnen.' },
  { re: /\\chi/, sym: 'χ<sub>K</sub>', text: 'Abminderungsbeiwert fürs Knicken (0 bis 1): der Anteil der vollen Tragkraft A · f<sub>y</sub>, der wegen des Knickens übrig bleibt.' },
  { re: /N_\{K,Rd,calc/, sym: 'N<sub>K,Rd,calc</sub>', text: 'Knickwiderstand aus der Formel χ<sub>K</sub> · A · f<sub>y</sub> / γ<sub>M1</sub>.' },
  { re: /N_\{K,Rd,tab/, sym: 'N<sub>K,Rd,tab</sub>', text: 'Knickwiderstand aus den Bemessungstafeln SZS C4 (γ<sub>M1</sub> = 1.05 ist schon drin), zwischen zwei Tabellenlängen linear interpoliert.' },
  { re: /N_\{K,Rd(\}|,[yz]\})/, sym: 'N<sub>K,Rd</sub>', text: 'Knickwiderstand: so viel Druck hält die Stütze, bevor sie ausknickt. Nachweis: N<sub>d</sub> / N<sub>K,Rd</sub> &lt; 1.0.' },
  { re: /\\lambda_[yz]/, sym: 'λ', text: 'Schlankheit = L<sub>K</sub> / i: lange, dünne Stützen haben ein grosses λ und knicken eher.' },
  { re: /\\lambda_\{rel|\\lambda_0/, sym: 'λ<sub>rel</sub>', text: 'Bezogene Schlankheit beim Holz: λ / λ<sub>0</sub> mit λ<sub>0</sub> = 57 (Vollholz) bzw. 60 (Brettschichtholz).' },
  { re: /\\beta_c/, sym: 'β<sub>c</sub>', text: 'Imperfektionsbeiwert Holz: 0.2 Vollholz, 0.1 Brettschichtholz (verleimte Lamellen sind gerader und gleichmässiger).' },
  { re: /k_\{?c/, sym: 'k<sub>c</sub>', text: 'Knickbeiwert beim Holz (0 bis 1), wie χ<sub>K</sub> beim Stahl.' },
  { re: /f_\{c,0,d/, sym: 'f<sub>c,0,d</sub>', text: 'Bemessungswert der Druckfestigkeit längs zur Faser (SIA 265); eff = mit η<sub>w</sub> und η<sub>t</sub>.' },
  { re: /\\eta_w|\\eta_t/, sym: 'η<sub>w</sub>, η<sub>t</sub>', text: 'Witterung (η<sub>w</sub>: geschützt 1.0, teilweise geschützt 0.8, direkt bewittert oder feucht 0.6) und Einwirkungsdauer (η<sub>t</sub> = 1.0, allgemein).' },
  { re: /\\eta(?![_a-z])/, sym: 'η', text: 'Ausnutzung: Einwirkung geteilt durch Widerstand. Bis 100 % ist der Nachweis erfüllt.' },
];

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');

// TeX-Quelltext aller Formeln eines Schritts (KaTeX legt ihn als Annotation ab)
function texOf(html) {
  const parts = [];
  const re = /<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g;
  let m;
  while ((m = re.exec(html))) parts.push(decode(m[1]));
  // Text in \text{…} (z. B. Einheiten) ist kein Formelzeichen: Inhalt weglassen
  return parts.join('\n').replace(/\\text\{[^}]*\}/g, '\\text{}');
}

// Neue Begriffe dieses Schritts (in der Reihenfolge, in der sie vorkommen); seen merkt sich die schon erklärten
export function termsBox(html, seen) {
  const source = texOf(html);
  if (!source) return '';
  const found = [];
  for (const term of TERMS) {
    if (seen.has(term.sym)) continue;
    const m = term.re.exec(source);
    if (m) found.push({ term, at: m.index });
  }
  if (!found.length) return '';
  found.sort((a, b) => a.at - b.at);
  for (const x of found) seen.add(x.term.sym);
  const items = found.map(({ term }) => `<div><dt>${term.sym}</dt><dd>${term.text}</dd></div>`).join('');
  return `<div class="d-terms"><div class="d-terms-title"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM6.5 19H18v-2H6.5a.5.5 0 0 0 0 1z" fill="currentColor"/></svg>Begriffe</div><dl>${items}</dl></div>`;
}
