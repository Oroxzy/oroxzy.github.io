// Begriffe des Lösungswegs von Fachwerker Web in einfachen Worten (Stufe „Erklärt“): die Box „Begriffe“ je Schritt
// (shared/design-terms.js termsBox) und die Erklärung beim Überfahren und Antippen der Formelzeichen
// (shared/term-tips.js initTermTips). Aufbau wie die gemeinsame Liste TERMS: re sucht das Zeichen im TeX-Quelltext der
// Formeln eines Schritts, sym ist das angezeigte Zeichen (HTML), text { de, en }, keys die Zeichen, wie sie in der
// gerenderten Formel stehen, wo sie sich nicht aus sym ablesen lassen (Familien wie D_1, D_2 … als RegExp).
// Aus TERMS übernommen sind nur ΣH, ΣV und ΣM; Lagerkräfte und Lasten stehen hier mit Fachwerk-Worten (und mit den
// Komponenten F_1,x / F_1,z schräger Lasten). Keine Zeichen aus TERMS, die hier Fremdes fangen würden (A, β, n, r …).
// Namen wie in solution.js: Stäbe O, U, D, V mit Nummer (Strich direkt am Buchstaben, D′₁), ohne Namen S mit Nummer;
// Lager A, B … von links; Lasten F mit Nummer; Winkel α, β, γ … je Knoten; Ritterpunkt R; Δ nur beim Verfahren Cramer.
import { TERMS } from '../shared/design-terms.js';

const shared = (sym) => {
  const term = TERMS.find((x) => x.sym === sym);
  if (!term) throw new Error(`Fachwerker: Begriff ${sym} fehlt in shared/design-terms.js`);
  return term;
};

// Name eines Stabs in TeX: „D_{1}“, mit Strich „D'_{1}“ (primeFirst), auch in \htmlData{barc=…}{…}
const barRe = (letter) => new RegExp(`(^|[^A-Za-z\\\\])${letter}'*_\\{\\d`);
// Zeichen in der Formel: D_1, mit Strich D_1′ bzw. D_′1 (je nach Reihenfolge im Index von KaTeX)
const barKey = (letter) => new RegExp(`^${letter}_[′']*\\d+[′']*$`);
const SIGN = { de: 'Positiv = Zug (zieht am Knoten), negativ = Druck (drückt auf den Knoten).', en: 'Positive = tension (pulls on the node), negative = compression (pushes on the node).' };
const bar = (letter, de, en) => ({
  re: barRe(letter), sym: `${letter}<sub>1</sub>`, keys: [barKey(letter)],
  text: { de: `${de} ${SIGN.de}`, en: `${en} ${SIGN.en}` },
});

export const FACHWERK_TERMS = [
  // Statische Bestimmtheit: s + r = 2·k bzw. s = 2·k − 3, bei zwei Festlagern r = 2 + 2 = 4 > 3
  { re: /(^|[^A-Za-z\\])s (\+ r )?= 2\\cdot k/, sym: 's', text: { de: 'Anzahl der Stäbe. Jeder Stab bringt eine unbekannte Stabkraft.', en: 'Number of bars. Each bar brings one unknown bar force.' } },
  { re: /(?<=s \+ )r(?= = 2)|(^|[^A-Za-z\\])r = \d/, sym: 'r', text: { de: 'Anzahl der Lagerkomponenten: Ein Festlager hält in zwei Richtungen (2), ein Loslager in einer (1).', en: 'Number of support components: a pinned support holds in two directions (2), a roller support in one (1).' } },
  { re: /2\\cdot k/, sym: 'k', text: { de: 'Anzahl der Knoten. Jeder Knoten liefert zwei Gleichungen: ΣH = 0 und ΣV = 0.', en: 'Number of nodes. Each node gives two equations: ΣH = 0 and ΣV = 0.' } },
  // Gleichgewicht (gemeinsame Texte)
  shared('ΣH = 0'),
  shared('ΣV = 0'),
  shared('ΣM = 0'),
  // Lagerkräfte und Lasten
  { re: /(^|[^A-Za-z\\])[A-H]_\{?[xz]\}?(?![A-Za-z])/, sym: 'A<sub>x</sub>, A<sub>z</sub>', keys: [/^[A-H]_[xz]$/],
    text: { de: 'Lagerkräfte: die Kräfte, mit denen die Lager das Fachwerk halten. Der Buchstabe nennt das Lager (von links A, B …), Index x waagrecht, z senkrecht. Unbekannte Lagerkräfte werden nach rechts bzw. oben angesetzt.',
      en: 'Support reactions: the forces with which the supports hold the truss. The letter names the support (from the left A, B …), index x horizontal, z vertical. Unknown support reactions are assumed to act to the right or upwards.' } },
  { re: /(^|[^A-Za-z\\])F_\{\d/, sym: 'F<sub>1</sub>', keys: [/^F_\d+(,[xz])?$/],
    text: { de: 'Last aus der Aufgabe in kN, nummeriert wie in der Skizze. Eine schräge Last wird zerlegt: F<sub>1,x</sub> waagrecht, F<sub>1,z</sub> senkrecht.',
      en: 'Load from the task in kN, numbered as in the sketch. An inclined load is split up: F<sub>1,x</sub> horizontal, F<sub>1,z</sub> vertical.' } },
  // Stabkräfte (Namen wie in den Kurstabellen: O, U, D, V; ohne Namen S mit Nummer)
  bar('O', 'Stabkraft in einem Stab des Obergurts (oberer Rand des Fachwerks).', 'Bar force in a bar of the top chord (upper edge of the truss).'),
  bar('U', 'Stabkraft in einem Stab des Untergurts (unterer Rand des Fachwerks).', 'Bar force in a bar of the bottom chord (lower edge of the truss).'),
  bar('D', 'Stabkraft in einer Diagonale (schräger Stab zwischen den Gurten).', 'Bar force in a diagonal (inclined bar between the chords).'),
  bar('V', 'Stabkraft in einer Vertikalen (senkrechter Stab zwischen den Gurten, auch Pfosten).', 'Bar force in a vertical (upright bar between the chords, also called a post).'),
  bar('S', 'Stabkraft in einem Stab ohne Buchstaben im Namen: S mit der Nummer aus der Skizze (heisst der Stab nur „100“, steht hier S<sub>100</sub>).', 'Bar force in a bar without a letter in its name: S with the number from the sketch (a bar named just “100” appears here as S<sub>100</sub>).'),
  // Winkel der schrägen Stäbe: je verschiedenem Winkel an einem Knoten ein Buchstabe (solution.js GREEK)
  { re: /\\(alpha|beta|gamma|delta|varepsilon|varphi|psi|omega)(?![A-Za-z])/, sym: 'α, β, γ', keys: ['α', 'β', 'γ', 'δ', 'ε', 'φ', 'ψ', 'ω'],
    text: { de: 'Winkel eines schrägen Stabs zur Horizontalen, aus dem Steigungsdreieck: α = arctan(Δz / Δx). Waagrechter Anteil der Stabkraft S · cos α, senkrechter S · sin α. Haben die Stäbe am Knoten verschiedene Winkel, heissen sie α, β, γ …',
      en: 'Angle of an inclined bar to the horizontal, from the slope triangle: α = arctan(Δz / Δx). Horizontal part of the bar force S · cos α, vertical part S · sin α. If the bars at a node have different angles, they are called α, β, γ …' } },
  // Verfahren Cramer
  { re: /\\Delta(?![A-Za-z])/, sym: 'Δ, Δ<sub>1</sub>, Δ<sub>2</sub>',
    text: { de: 'Determinanten der Cramer’schen Regel: Δ aus den Beiwerten der beiden Gleichungen; für Δ<sub>1</sub> bzw. Δ<sub>2</sub> ersetzt die rechte Seite die erste bzw. zweite Spalte. Erste Unbekannte = Δ<sub>1</sub> / Δ, zweite = Δ<sub>2</sub> / Δ.',
      en: 'Determinants of Cramer’s rule: Δ from the coefficients of both equations; for Δ<sub>1</sub> or Δ<sub>2</sub> the right-hand side replaces the first or second column. First unknown = Δ<sub>1</sub> / Δ, second = Δ<sub>2</sub> / Δ.' } },
  // Ritterschnitt
  { re: /M_\{\(R\)\}/, sym: 'R',
    text: { de: 'Ritterpunkt: Schnittpunkt der verlängerten Wirkungslinien zweier geschnittener Stäbe. Als Drehpunkt für ΣM fallen diese beiden Stäbe heraus. Er muss kein Knoten sein.',
      en: 'Ritter point: intersection of the extended lines of action of two cut bars. Used as the pivot for ΣM, these two bars drop out. It does not have to be a node.' } },
  { re: /_\{\\perp\}/, sym: 'F<sub>⊥</sub>', keys: [/_⊥$/],
    text: { de: 'Richtung quer zu den parallelen geschnittenen Stäben (⊥ = senkrecht dazu). In ΣF<sub>⊥</sub> = 0 zählen nur die Kraftanteile in dieser Richtung; die parallelen Stäbe selbst fallen heraus.',
      en: 'Direction across the parallel cut bars (⊥ = perpendicular to them). In ΣF<sub>⊥</sub> = 0 only the force components in this direction count; the parallel bars themselves drop out.' } },
];
