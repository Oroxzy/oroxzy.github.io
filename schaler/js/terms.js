// Schaler – Formelzeichen im Erklärmodus („Erklärt“): Kasten „Begriffe“ je Schritt und Erklärung beim Überfahren
// und Antippen der Zeichen (shared/design-terms.js termsBox, shared/term-tips.js), wie in StatiCulator und Grundbauer.
//
//   termsFor(mode)        Liste für model.mode 'pressure' (Schalungsdruck mit Gurten, Ankern, Stützbock,
//                         Rahmenschalung, Rückverankerung, Nachweisen der Teile), 'buoyancy' (Auftrieb) oder 'trench'
//                         (Graben, einseitige Baugrube mit Schrägsteifen und Fundamenten, Verbaubox); einmal gebildet
//   withTerms(html, list) setzt den Kasten in jeden Schritt vor die erste „Warum?“-Box, sonst ans Ende des Schritts;
//                         jedes Zeichen nur beim ersten Schritt, in dem es vorkommt (seen je Lösungsweg neu)
//
// Ein Begriff ohne areas gilt überall. In jeder Liste erklärt genau ein Begriff ein Zeichen. Hat ein griechisches
// oder indiziertes Zeichen in einem Bereich zwei Bedeutungen, nennt der Text beide (σ und γ beim Schalungsdruck,
// α und N_d im Grabenverbau, V_k, R_i). Einzelbuchstaben ohne Index nur, wo sie im Bereich eindeutig sind; weggelassen
// sind darum beim Schalungsdruck A, B, C, D, E, H, S, a, b und t (Gurtnamen, Grundfläche, Querschnitt, Stützenseite,
// Strebe, Dicke …) und im Grabenverbau b und q. Grossbuchstaben beim Schalungsdruck sind zugleich Namen der Gurte
// (A, B, C … von unten, beliebig viele; der sechste heisst F): F, L, K, P, M, N, Z und U werden darum nur in ihrer
// eigenen Formel erkannt, w (Durchbiegung) nur in den Formeln der Durchbiegung (sonst Stützenseite, Elementbreite).
//
// Index als Text: Schaler schreibt einige Indizes als \text{…} (F_{\text{zul}}, w_{\text{Schalhaut}}, auf Englisch
// lim, req, sheathing …). texOf leert \text{…}; liftTex hebt darum den Text eines Index vor dem Kasten heraus
// (F_{zul}). In der Formel selbst (Erklärung beim Überfahren) steht er als \text{}: die Regeln nehmen X_{\text{}}
// auch an, und die Schlüssel (KaTeX zeigt „F_zul“, „w_Schalhaut“) wählen den Begriff. Zwei Schlüssel sehen in KaTeX
// anders aus und stehen darum in keys: ü im Index als u + ¨ („N_Du¨bel“, „w_Tra¨ger“), Index mit Hochzahl ohne
// Trennung (h_d^2 → „h_d2“, t_F^2, λ_rel^2).
//
// ΣH, ΣV, ΣM: ΣH kommt aus der gemeinsamen Liste (shared/design-terms.js TERMS, dasselbe Objekt, nichts geändert);
// ihr Text passt zu \Sigma H = 0: A = F − B. ΣM nicht: Der gemeinsame Text setzt den Drehpunkt in Klammern an den Index
// und „↻ im Uhrzeigersinn positiv“ – Schaler schreibt \Sigma M_{A} = 0: B · (…) = F_1 · (…) ohne beides, der Text
// würde in die Irre führen. Ein eigener Text für ΣH, ΣV oder ΣM gehört in die gemeinsame Liste, nicht hierher; ΣM
// bleibt darum vorerst ohne Erklärung. ΣV kommt in Schaler nicht vor.
import { termsBox, TERMS } from '../shared/design-terms.js';

const T = (de, en) => ({ de, en });

// Vor einem Buchstaben kein Buchstabe, keine Ziffer, kein Backslash (TeX-Befehl), kein Unterstrich und kein #
// (Farbe #15803d). Griechische Zeichen beginnen selbst mit \ und dürfen direkt hinter \cos, \tan … stehen.
const PRE = '(?:^|[^A-Za-z0-9\\\\_#])';
const pre = (base) => (base.startsWith('\\') ? '' : PRE);
// nicht selbst in einem Index (R_{A}, R_{\max,A}: A ist dort der Name der Lage)
const OUT = '(?<!_\\{[^{}]*)';
// Zeichen mit Index: X_y, X_{y}, X_{name,…}, auch X_{\text{}} (Formel ohne gehobenen Index)
const ix = (base, names) => new RegExp(`${pre(base)}${OUT}${base}_(?:\\{(?:(?:${names})(?![A-Za-z])|\\\\text\\{\\})|(?:${names})(?![A-Za-z0-9]))`);
// Zeichen mit dem Namen einer Lage oder eines Gurts als Index: R_{A}, c_A
const lvl = (base) => `${PRE}${OUT}${base}_(?:\\{[A-Z]\\}|[A-Z](?![A-Za-z0-9,]))`;
// Zeichen ohne Index; after: Zusammenhang dahinter (Lookahead), wo das Zeichen sonst mehrdeutig wäre
const one = (sym, after = '') => `${pre(sym)}${OUT}${sym}(?![A-Za-z0-9_{'])${after}`;
const alone = (sym, after = '') => new RegExp(one(sym, after));

// Schalungsdruck: von der Steiggeschwindigkeit über das Druckbild zu Schalhaut, Träger, Gurt, Ankern und Stützbock
const PRESSURE = [
  { re: ix('Q', 'b'), sym: 'Q<sub>b</sub>', text: T('Betonierleistung: so viel Beton wird je Stunde eingebaut, in m³/h.', 'Placing rate: volume of concrete placed per hour, in m³/h.') },
  { re: new RegExp(`${PRE}(?:V_K|t_K)(?![A-Za-z0-9])`), sym: 'V<sub>K</sub>, t<sub>K</sub>', text: T('Kübelbetrieb: V<sub>K</sub> ist der Inhalt eines Kübels in m³, t<sub>K</sub> die Zeit von Kübel zu Kübel in Minuten.', 'Bucket placing: V<sub>K</sub> is the volume of one bucket in m³, t<sub>K</sub> the time from one bucket to the next in minutes.') },
  { re: new RegExp(`\\\\dfrac\\{L(?:\\}| -)|${one('L', '(?= \\\\cdot d(?![A-Za-z])| -)')}`), sym: 'L', text: T('Länge der Wand, in m.', 'Length of the wall, in m.') },
  { re: alone('d'), sym: 'd', text: T('Dicke der Wand, in m.', 'Thickness of the wall, in m.') },
  { re: ix('V', 'b'), sym: 'V<sub>b</sub>', text: T('Betonmenge bis zur Betonierhöhe: Grundfläche mal Höhe, in m³.', 'Volume of concrete up to the placing height: plan area times height, in m³.') },
  { re: ix('T', 'b'), sym: 'T<sub>b</sub>', text: T('Betonierdauer: so lange dauert es, bis die Schalung gefüllt ist, in h.', 'Placing time: how long it takes to fill the formwork, in h.') },
  { re: alone('v'), sym: 'v', text: T('Steiggeschwindigkeit: so schnell steigt der Beton in der Schalung, in m/h. Je schneller, desto grösser der Frischbetondruck.', 'Rate of rise: how fast the concrete rises in the formwork, in m/h. The faster, the higher the fresh concrete pressure.') },
  { re: ix('K', '1'), sym: 'K<sub>1</sub>', text: T('Beiwert für das Erstarrungsende nach DIN 18218: 1.0 bei t<sub>E</sub> = 5 h, grösser bei Beton, der langsamer erstarrt.', 'Factor for the final setting time to DIN 18218: 1.0 for t<sub>E</sub> = 5 h, larger for concrete that sets more slowly.') },
  { re: ix('t', 'E'), sym: 't<sub>E</sub>', text: T('Erstarrungsende des Betons, in h: so lange dauert es, bis der Beton nicht mehr weich ist. Langsam erstarrender Beton drückt länger und stärker.', 'Final setting time of the concrete, in h: the time until the concrete is no longer soft. Slow-setting concrete presses longer and harder.') },
  { re: ix('\\\\sigma', 'hk'), sym: 'σ<sub>hk</sub>', text: T('Frischbetondruck nach DIN 18218: waagrechter (h) charakteristischer (k) Druck des frischen Betons auf die Schalung, in kN/m². σ<sub>hk,max</sub> ist der grösste Wert.', 'Fresh concrete pressure to DIN 18218: horizontal (h) characteristic (k) pressure of the fresh concrete on the formwork, in kN/m². σ<sub>hk,max</sub> is the largest value.') },
  { re: alone('\\\\lambda'), sym: 'λ', text: T('Beiwert für die Wichte: γ<sub>c</sub> / 25. Die Formeln der DIN 18218 gelten für 25 kN/m³; leichterer oder schwererer Beton drückt im gleichen Verhältnis weniger oder mehr.', 'Factor for the unit weight: γ<sub>c</sub> / 25. The DIN 18218 formulas apply to 25 kN/m³; lighter or heavier concrete presses less or more in the same ratio.') },
  { re: ix('\\\\gamma', 'c'), sym: 'γ<sub>c</sub>', text: T('Wichte des Frischbetons, in kN/m³ (Normalbeton 25).', 'Unit weight of the fresh concrete, in kN/m³ (normal concrete 25).') },
  { re: ix('f', 'T'), sym: 'f<sub>T</sub>', text: T('Temperaturbeiwert: Beton, der beim Einbau wärmer ist als die Bezugstemperatur, erstarrt schneller und drückt weniger (3 % je Kelvin, nicht unter 0.70); kälterer Beton drückt mehr.', 'Temperature factor: concrete that is warmer than the reference temperature when placed sets faster and presses less (3 % per kelvin, not below 0.70); colder concrete presses more.') },
  { re: alone('\\\\gamma'), sym: 'γ', text: T('Wichte des Frischbetons bzw. der Flüssigkeit, in kN/m³. Beim Stützbock, wenn die Resultierende am Fuss steiler steht als der Anker, heisst so auch der Winkel der Umlenkkraft U gegen die Waagrechte.', 'Unit weight of the fresh concrete or of the liquid, in kN/m³. For a brace frame where the resultant at the foot is steeper than the anchor, γ is also the angle of the deviation force U to the horizontal.') },
  { re: alone('P', '(?= = \\()'), sym: 'P', text: T('Frischbetondruck nach Ertingshausen/Specht, in kN/m².', 'Fresh concrete pressure after Ertingshausen/Specht, in kN/m².') },
  { re: new RegExp(`\\\\cdot K(?![A-Za-z0-9_{])|${one('K', '(?= = \\d)')}`), sym: 'K', text: T('Beiwert aus der Tabelle nach Ertingshausen/Specht: hängt von der Konsistenz und der Temperatur des Betons ab.', 'Factor from the Ertingshausen/Specht table: depends on the consistency and the temperature of the concrete.') },
  { re: ix('\\\\sigma', '\\\\max'), sym: 'σ<sub>max</sub>', text: T('Grösster Frischbetondruck, mit dem bemessen wird, in kN/m² (nach DIN 18218 gleich σ<sub>hk,max</sub>).', 'Largest fresh concrete pressure used for the design, in kN/m² (to DIN 18218 equal to σ<sub>hk,max</sub>).') },
  { re: ix('h', 'F'), sym: 'h<sub>F</sub>', text: T('Höhe des Flüssigkeitsspiegels über der Unterkante, in m.', 'Height of the liquid surface above the base, in m.') },
  { re: ix('h', 's'), sym: 'h<sub>s</sub>', text: T('Hydrostatische Druckhöhe: bis zu dieser Tiefe unter dem Betonspiegel wächst der Druck wie in einer Flüssigkeit (γ · Tiefe), darunter bleibt er bei σ<sub>max</sub>.', 'Hydrostatic pressure height: down to this depth below the concrete surface the pressure grows as in a liquid (γ · depth); below it stays at σ<sub>max</sub>.') },
  { re: ix('h', 'E'), sym: 'h<sub>E</sub>', text: T('Betonhöhe beim Erstarrungsende (v · t<sub>E</sub>): Ist h<sub>E</sub> kleiner als die Betonierhöhe, ist der unterste Beton schon erstarrt, bevor oben fertig betoniert ist.', 'Concrete height at final setting (v · t<sub>E</sub>): if h<sub>E</sub> is less than the placing height, the lowest concrete has set before placing is finished at the top.') },
  { re: new RegExp(`${PRE}${OUT}F_\\{\\d`), sym: 'F<sub>1</sub>, F<sub>2</sub>', keys: [/^F_\d+$/], text: T('Teilkräfte des Druckbilds je m Breite der Schalung: Fläche eines Rechtecks oder Dreiecks unter dem Druckbild, in kN/m.', 'Partial forces of the pressure diagram per m width of formwork: area of a rectangle or triangle under the diagram, in kN/m.') },
  { re: alone('F', '(?= = F_\\{1\\}| - |\\s*(?:\\n|$))'), sym: 'F', text: T('Resultierende: Summe der Teilkräfte, also der ganze Frischbetondruck je m Breite der Schalung, in kN/m.', 'Resultant: sum of the partial forces, i.e. the total fresh concrete pressure per m width of formwork, in kN/m.') },
  { re: alone('\\\\sigma'), sym: 'σ', text: T('Druck an einer Stelle des Druckbilds, in kN/m² (σ(y): in der Höhe y). Beim Gurt die Biegespannung M<sub>d</sub> / W, in N/mm².', 'Pressure at a point of the diagram, in kN/m² (σ(y): at height y). For the waler the bending stress M<sub>d</sub> / W, in N/mm².') },
  { re: alone('y'), sym: 'y', text: T('Höhe über der Unterkante der Schalung, in m; bei einer Teilkraft die Höhe, in der sie angreift (Schwerpunkt ihrer Fläche).', 'Height above the base of the formwork, in m; for a partial force the height at which it acts (centroid of its area).') },
  { re: new RegExp(`${lvl('y')}|${PRE}${OUT}y_i(?![A-Za-z0-9])`), sym: 'y<sub>A</sub>, y<sub>B</sub>', keys: [/^y_(?:[A-Z]|i)$/], text: T('Höhe des Lagers A, B, C … über der Unterkante der Schalung, in m (y<sub>i</sub>: eines beliebigen Lagers). Die Lager (Gurte bzw. Ankerlagen) sind von unten nach oben benannt; ihre Lagerkraft in kN/m trägt denselben Buchstaben.', 'Height of support A, B, C … above the base of the formwork, in m (y<sub>i</sub>: of any support). The supports (walers or tie levels) are named from the bottom up; their reaction in kN/m carries the same letter.') },
  { re: new RegExp(`\\\\Sigma\\s*R|${PRE}${OUT}R_i(?![A-Za-z0-9])`), sym: 'R<sub>i</sub>, ΣR', keys: ['R_i', 'ΣR'], text: T('R<sub>i</sub>: Lagerkraft am Lager i (A, B, C …); ΣR: Summe aller Lagerkräfte – sie muss gleich der Resultierenden F sein. Beim Riegel je Element: die Kräfte an seinen Ankern für q = 1 kN/m.', 'R<sub>i</sub>: reaction at support i (A, B, C …); ΣR: sum of all reactions – it must equal the resultant F. For the waler per panel: the forces at its ties for q = 1 kN/m.') },
  // gemeinsame Liste: Gleichgewicht in waagrechter Richtung (\Sigma H = 0: A = F − B)
  ...TERMS.filter((term) => term.sym === 'ΣH = 0'),
  { re: ix('q', 'd'), sym: 'q<sub>d</sub>', text: T('Bemessungslast mit Lastbeiwert γ<sub>F</sub>: auf die Schalhaut als Flächenlast in kN/m², auf den Gurt als Streckenlast in kN/m.', 'Design load with load factor γ<sub>F</sub>: on the sheathing as an area load in kN/m², on the waler as a line load in kN/m.') },
  { re: alone('l'), sym: 'l', text: T('Spannweite: bei der Schalhaut der Trägerabstand, beim Gurt der Anker- bzw. Bockabstand, in m.', 'Span: for the sheathing the beam spacing, for the waler the tie or frame spacing, in m.') },
  { re: ix('\\\\sigma', 'm'), sym: 'σ<sub>m</sub>', text: T('Biegespannung in der Schalhaut: M<sub>d</sub> / W, in N/mm².', 'Bending stress in the sheathing: M<sub>d</sub> / W, in N/mm².') },
  { re: ix('V', 'd'), sym: 'V<sub>d</sub>', text: T('Bemessungsquerkraft: grösste Querkraft mit Lastbeiwert γ<sub>F</sub>.', 'Design shear force: largest shear force including the load factor γ<sub>F</sub>.') },
  { re: alone('\\\\tau'), sym: 'τ', text: T('Schubspannung, in N/mm²: in der Schalhaut 1.5 · V<sub>d</sub> / A (Rechteck), im Gurt V<sub>d</sub> · S / (I · t).', 'Shear stress, in N/mm²: in the sheathing 1.5 · V<sub>d</sub> / A (rectangle), in the waler V<sub>d</sub> · S / (I · t).') },
  { re: alone('w', '(?= = (?:\\\\dfrac\\{5|R_\\{\\\\max\\}))'), sym: 'w', text: T('Durchbiegung des Bauteils, in mm (mit der Last ohne Lastbeiwert).', 'Deflection of the member, in mm (with the load without load factor).') },
  { re: new RegExp(`${PRE}E\\s?I(?![A-Za-z0-9_])|\\{I \\\\cdot t\\}`), sym: 'EI', keys: ['E', 'I'], text: T('Biegesteifigkeit: E-Modul E (wie steif der Baustoff ist) mal Flächenträgheitsmoment I (wie weit das Material von der Biegeachse entfernt liegt). Je grösser, desto kleiner die Durchbiegung.', 'Bending stiffness: modulus of elasticity E (how stiff the material is) times second moment of area I (how far the material lies from the bending axis). The larger, the smaller the deflection.') },
  { re: ix('f', 'm,d'), sym: 'f<sub>m,d</sub>', text: T('Biegefestigkeit der Schalhaut, Bemessungswert (k<sub>mod</sub> · f<sub>m,k</sub> / γ<sub>M</sub>), in N/mm².', 'Bending strength of the sheathing, design value (k<sub>mod</sub> · f<sub>m,k</sub> / γ<sub>M</sub>), in N/mm².') },
  { re: ix('f', 'm,k'), sym: 'f<sub>m,k</sub>', text: T('Biegefestigkeit der Schalhaut, charakteristisch (Wert des Herstellers, ohne Sicherheit), in N/mm².', 'Bending strength of the sheathing, characteristic (manufacturer’s value, without safety), in N/mm².') },
  { re: ix('f', 'v,d'), sym: 'f<sub>v,d</sub>', text: T('Schubfestigkeit der Schalhaut, Bemessungswert, in N/mm².', 'Shear strength of the sheathing, design value, in N/mm².') },
  { re: ix('q', 'k'), sym: 'q<sub>k</sub>', text: T('Last auf den Träger je m: Druck σ(y) mal Trägerabstand a, charakteristisch (ohne Lastbeiwert), in kN/m; q<sub>k,max</sub> beim grössten Druck.', 'Load on the beam per m: pressure σ(y) times beam spacing a, characteristic (without load factor), in kN/m; q<sub>k,max</sub> at the largest pressure.') },
  { re: ix('M', 'k'), sym: 'M<sub>k</sub>', text: T('Grösstes Biegemoment im Träger aus q<sub>k</sub>, charakteristisch (ohne Lastbeiwert), in kNm.', 'Largest bending moment in the beam from q<sub>k</sub>, characteristic (without load factor), in kNm.') },
  { re: ix('V', 'k'), sym: 'V<sub>k</sub>', text: T('Grösste Querkraft im Träger aus q<sub>k</sub>, charakteristisch, in kN. In der Belastungstabelle des Stützbocks dagegen die Abstützkraft je Bock.', 'Largest shear force in the beam from q<sub>k</sub>, characteristic, in kN. In the load table of the brace frame, however, the support force per frame.') },
  { re: ix('V', '1'), sym: 'V<sub>1</sub>', text: T('Kraft am vorderen Fuss je Stützbock (Kontrolle der Belastungstabelle): F · e − V<sub>k</sub>, in kN.', 'Force at the front foot per brace frame (check of the load table): F · e − V<sub>k</sub>, in kN.') },
  { re: ix('w', '\\\\max'), sym: 'w<sub>max</sub>', text: T('Grösste Durchbiegung des Trägers, in mm.', 'Largest deflection of the beam, in mm.') },
  { re: ix('M', 'Rd'), sym: 'M<sub>Rd</sub>', text: T('Biegewiderstand des Trägers (Bemessungswert), in kNm; bei Trägern aus dem Katalog 1.5 × zulässiges Moment des Herstellers.', 'Bending resistance of the beam (design value), in kNm; for catalogue beams 1.5 × the manufacturer’s permissible moment.') },
  { re: ix('V', 'Rd'), sym: 'V<sub>Rd</sub>', text: T('Querkraftwiderstand des Trägers (Bemessungswert), in kN; bei Trägern aus dem Katalog 1.5 × zulässige Querkraft des Herstellers.', 'Shear resistance of the beam (design value), in kN; for catalogue beams 1.5 × the manufacturer’s permissible shear force.') },
  { re: ix('R', '\\\\max\\}'), sym: 'R<sub>max</sub>', text: T('Grösste Lagerkraft aller Gurte, in kN/m: die Streckenlast auf den am stärksten belasteten Gurt.', 'Largest reaction of all walers, in kN/m: the line load on the most heavily loaded waler.') },
  { re: alone('c'), sym: 'c', text: T('Kragarm: Abstand des äussersten Ankers bzw. Stützbocks vom Ende des Gurts, in m.', 'Cantilever: distance of the outermost tie or brace frame from the end of the waler, in m.') },
  { re: ix('\\\\sigma', 'v'), sym: 'σ<sub>v</sub>', text: T('Vergleichsspannung aus Biegung und Schub: √(σ² + 3 · τ²), in N/mm².', 'Equivalent stress from bending and shear: √(σ² + 3 · τ²), in N/mm².') },
  { re: ix('f', 'y,d'), sym: 'f<sub>y,d</sub>', text: T('Fliessgrenze des Stahls, Bemessungswert: charakteristischer Wert geteilt durch γ<sub>M</sub>, in N/mm². Für den Schub zählt f<sub>y,d</sub> / √3.', 'Yield strength of the steel, design value: characteristic value divided by γ<sub>M</sub>, in N/mm². For shear, f<sub>y,d</sub> / √3 applies.') },
  // Riegel je Element (Stabrechnung für 1 kN/m) und Riegel nach der Tabelle von Doka
  { re: /\\hat\s*[MVw]/, sym: 'M̂, V̂, ŵ', keys: ['^', 'M^_A', 'M', 'V'], text: T('Moment, Querkraft und Durchbiegung des Riegels für 1 kN/m Last (Stabrechnung); mal der wirklichen Last geben sie die Schnittgrössen. M̂<sub>A</sub>: Moment des Ausgleichsriegels.', 'Moment, shear force and deflection of the waler for a load of 1 kN/m (beam analysis); multiplied by the actual load they give the internal forces. M̂<sub>A</sub>: moment of the filler waler.') },
  { re: alone('q'), sym: 'q', text: T('Einheitslast 1 kN/m auf den Riegel: Mit ihr sind die Lagerkräfte R<sub>i</sub> und die Werte M̂, V̂, ŵ gerechnet.', 'Unit load of 1 kN/m on the waler: the reactions R<sub>i</sub> and the values M̂, V̂, ŵ are calculated with it.') },
  { re: ix('q', 'R,k'), sym: 'q<sub>R,k</sub>', text: T('Zulässige Riegellast nach der Tabelle des Herstellers, in kN/m; verglichen mit der charakteristischen Lagerkraft.', 'Permissible waler load from the manufacturer’s table, in kN/m; compared with the characteristic reaction.') },
  { re: ix('N', 'R,k'), sym: 'N<sub>R,k</sub>', text: T('Ankerkraft nach der Tabelle des Herstellers, die zur Riegellast q<sub>R,k</sub> gehört, in kN.', 'Tie force from the manufacturer’s table belonging to the waler load q<sub>R,k</sub>, in kN.') },
  { re: ix('\\\\eta', 'A'), sym: 'η<sub>A</sub>', text: T('Ausnutzung des Ausgleichsriegels: Riegellast im Verhältnis zur Tabelle, vergrössert im Verhältnis der Momente M̂<sub>A</sub> / M̂. Bis 1 hält er.', 'Utilisation of the filler waler: waler load relative to the table, increased in the ratio of the moments M̂<sub>A</sub> / M̂. Up to 1 it holds.') },
  { re: ix('p', 'zul|lim'), sym: 'p<sub>zul</sub>', en: 'p<sub>lim</sub>', text: T('Zulässiger Frischbetondruck der Rahmenschalung nach Hersteller, in kN/m².', 'Permissible fresh concrete pressure of the panel formwork according to the manufacturer, in kN/m².') },
  // Anker, Rückverankerung
  { re: ix('F', 'zul|lim'), sym: 'F<sub>zul</sub>', en: 'F<sub>lim</sub>', text: T('Zulässige Kraft der Verankerung (Anker, Dübel bzw. Anker des Stützbocks), in kN: Gebrauchslast des Herstellers, die Sicherheit steckt schon drin. Verglichen wird mit der charakteristischen Kraft.', 'Permissible force of the anchorage (tie, anchor or anchors of the brace frame), in kN: the manufacturer’s working load with the safety already included. It is compared with the characteristic force.') },
  { re: ix('F', 'Stab|rod'), sym: 'F<sub>Stab</sub>', en: 'F<sub>rod</sub>', text: T('Tragkraft des Ankerstabs (zulässige Last des Herstellers), in kN.', 'Capacity of the tie rod (manufacturer’s permissible load), in kN.') },
  { re: ix('N', 'Dübel|anchor'), sym: 'N<sub>Dübel</sub>', en: 'N<sub>anchor</sub>', keys: ['N_Dübel', 'N_Du\u00a8bel', 'N_anchor'], text: T('Tragkraft des Dübels bzw. Felsankers im Fels oder Beton nach Hersteller, in kN. Der kleinere Wert von Stab und Dübel zählt.', 'Capacity of the anchor in rock or concrete according to the manufacturer, in kN. The smaller value of rod and anchor governs.') },
  { re: ix('a', 'erf|req'), sym: 'a<sub>erf</sub>', en: 'a<sub>req</sub>', text: T('Grösster Ankerabstand, den die Tragkraft zulässt: F<sub>zul</sub> geteilt durch die grösste Lagerkraft, in m.', 'Largest tie spacing the capacity allows: F<sub>lim</sub> divided by the largest reaction, in m.') },
  { re: ix('a', 'Anker|tie'), sym: 'a<sub>Anker</sub>', en: 'a<sub>tie</sub>', text: T('Ankerabstand, den der Anker allein zulässt (auf 5 cm abgerundet) – bevor Gurt und Ebenheit geprüft sind.', 'Tie spacing allowed by the tie alone (rounded down to 5 cm) – before the waler and flatness are checked.') },
  { re: ix('a', 'L'), sym: 'a<sub>L</sub>, a<sub>L,erf</sub>', en: 'a<sub>L</sub>, a<sub>L,req</sub>', keys: ['a_L'], text: T('Einflussbreite eines Ankers im liegenden Element (ℓ / 2), in m; a<sub>L,erf</sub>: der grösste Wert, den die Tragkraft zulässt.', 'Tributary width of a tie in the horizontal panel (ℓ / 2), in m; a<sub>L,req</sub>: the largest value the capacity allows.') },
  { re: new RegExp(lvl('Z')), sym: 'Z<sub>A</sub>, Z<sub>B</sub>', keys: [/^Z_[A-Z]$/], text: T('Ankerkraft an der Gurtlage A, B, … der Stütze: Gurtkraft mal Seitenbreite w, geteilt auf zwei Anker, in kN.', 'Tie force at waler level A, B, … of the column: waler force times side width w, shared by two ties, in kN.') },
  { re: ix('n', 'E'), sym: 'n<sub>E</sub>', text: T('Anzahl Elemente bzw. Riegel entlang der Wand (aufgerundet).', 'Number of panels or walers along the wall (rounded up).') },
  { re: ix('n', 'L'), sym: 'n<sub>L</sub>', text: T('Anzahl Anker in einer Lage der liegenden Elemente.', 'Number of ties per level in the horizontal panels.') },
  { re: alone('n'), sym: 'n', text: T('Anzahl der Stellen entlang der Wand (Anker bzw. Stützböcke).', 'Number of positions along the wall (ties or brace frames).') },
  { re: alone('s'), sym: 's', text: T('Abstand der Stellen, gleichmässig verteilt und auf 5 cm gerundet (ab oder auf, der kleinere Rand gilt), in m.', 'Spacing of the positions, evenly distributed and rounded to 5 cm (down or up, the smaller edge applies), in m.') },
  { re: alone('r'), sym: 'r', text: T('Randabstand: Abstand der äussersten Stelle vom Wandende, in m.', 'Edge distance: distance of the outermost position from the end of the wall, in m.') },
  { re: /\\ell(?![A-Za-z])/, sym: 'ℓ, ℓ<sub>A</sub>', keys: ['ℓ', 'ℓ_A'], text: T('Länge eines Riegels bzw. Elements, in m; ℓ<sub>A</sub>: Länge des kürzeren Ausgleichs am Wandende.', 'Length of a waler or panel, in m; ℓ<sub>A</sub>: length of the shorter filler at the wall end.') },
  // Stützbock
  { re: ix('n', 'A'), sym: 'n<sub>A</sub>', text: T('Anzahl Anker je Stützbock.', 'Number of anchors per brace frame.') },
  { re: /\\min\(N;/, sym: 'N', text: T('Tragkraft eines Ankers in der Bodenplatte nach Hersteller, in kN.', 'Capacity of one anchor in the base slab according to the manufacturer, in kN.') },
  { re: new RegExp(`${one('M', '(?= = \\\\Sigma)')}|\\\\dfrac\\{M\\}`), sym: 'M', text: T('Kippmoment um den Fuss des Stützbocks: jede Lagerkraft mal ihre Höhe, in kNm/m.', 'Overturning moment about the foot of the brace frame: each reaction times its height, in kNm/m.') },
  { re: ix('S', 'h'), sym: 'S<sub>h</sub>', text: T('Waagrechter Anteil der Strebenkraft: Kippmoment geteilt durch die Höhe h<sub>d</sub> des Strebenanschlusses, in kN/m.', 'Horizontal component of the strut force: overturning moment divided by the height h<sub>d</sub> of the strut connection, in kN/m.') },
  { re: ix('h', 'd'), sym: 'h<sub>d</sub>', keys: ['h_d', 'h_d2'], text: T('Höhe des Strebenanschlusses am Pfosten über dem Fuss, in m.', 'Height of the strut connection on the post above the foot, in m.') },
  { re: alone('Z', '(?= = \\\\dfrac\\{M\\}| = \\d|\\^2|\\}\\{H\\})'), sym: 'Z', text: T('Zugkraft am Fuss des Stützbocks: Kippmoment geteilt durch den Hebelarm b, in kN/m.', 'Tensile force at the foot of the brace frame: overturning moment divided by the lever arm b, in kN/m.') },
  { re: ix('Z', 'k'), sym: 'Z<sub>k</sub>', text: T('Ankerkraft je Bock aus der Belastungstabelle des Herstellers (charakteristisch), in kN.', 'Anchor force per frame from the manufacturer’s load table (characteristic), in kN.') },
  { re: alone('\\\\alpha'), sym: 'α', text: T('Neigung der Resultierenden aus H und Z am Fuss gegen die Waagrechte.', 'Inclination of the resultant of H and Z at the foot to the horizontal.') },
  { re: alone('\\\\varphi'), sym: 'φ', text: T('Neigung des Ankers gegen die Waagrechte (meist 45°).', 'Inclination of the anchor to the horizontal (usually 45°).') },
  { re: ix('F', 'A'), sym: 'F<sub>A</sub>', text: T('Kraft im schrägen Anker je m Wand, in kN/m; je Stützbock mal den Bockabstand e.', 'Force in the inclined anchor per m of wall, in kN/m; per brace frame times the frame spacing e.') },
  { re: alone('\\\\beta'), sym: 'β', text: T('Knickwinkel des Ankerstabs an der Plattenoberkante: α − φ.', 'Kink angle of the anchor rod at the top of the slab: α − φ.') },
  { re: alone('U', '(?= = 2 | \\\\cdot \\\\(?:sin|cos)| = \\d)'), sym: 'U', text: T('Umlenkkraft: Der Anker knickt an der Plattenoberkante ab, die Bodenplatte nimmt diese Kraft auf (2 · F<sub>A</sub> · sin(β/2)).', 'Deviation force: the anchor kinks at the top of the slab and the base slab takes this force (2 · F<sub>A</sub> · sin(β/2)).') },
  { re: ix('U', 'V|H'), sym: 'U<sub>V</sub>, U<sub>H</sub>', text: T('Senkrechter und waagrechter Anteil der Umlenkkraft U, für die Bewehrung der Bodenplatte.', 'Vertical and horizontal component of the deviation force U, for the reinforcement of the base slab.') },
  { re: alone('e'), sym: 'e', text: T('Abstand der Stützböcke (Einflussbreite je Bock), in m.', 'Spacing of the brace frames (tributary width per frame), in m.') },
  { re: ix('e', 'erf|req'), sym: 'e<sub>erf</sub>', en: 'e<sub>req</sub>', text: T('Grösster Bockabstand, den die Verankerung zulässt: F<sub>zul</sub> / F<sub>A</sub>, in m.', 'Largest frame spacing the anchorage allows: F<sub>lim</sub> / F<sub>A</sub>, in m.') },
  { re: ix('e', 'Anker|anchor'), sym: 'e<sub>Anker</sub>', en: 'e<sub>anchor</sub>', text: T('Bockabstand, den Verankerung und Belastungstabelle zulassen (auf 5 cm abgerundet) – bevor Gurt und Ebenheit geprüft sind.', 'Frame spacing allowed by the anchorage and the load table (rounded down to 5 cm) – before the waler and flatness are checked.') },
  { re: ix('e', '\\\\max'), sym: 'e<sub>max</sub>', text: T('Grösster Bockabstand nach der Belastungstabelle des Herstellers, in m.', 'Largest frame spacing according to the manufacturer’s load table, in m.') },
  { re: ix('p', '\\\\max'), sym: 'p<sub>max</sub>', text: T('Grösster Frischbetondruck, für den der Hersteller den Stützbock angibt, in kN/m².', 'Largest fresh concrete pressure for which the manufacturer specifies the brace frame, in kN/m².') },
  // Ebenheit
  { re: /\\Sigma\s*w/, sym: 'Σw', keys: ['Σw'], text: T('Summe der Durchbiegungen von Schalhaut, Träger und Gurt, in mm: so weit weicht die Betonfläche höchstens von der Ebene ab.', 'Sum of the deflections of sheathing, beam and waler, in mm: the most the concrete surface deviates from flat.') },
  { re: ix('w', 'Schalhaut|Träger|Gurt|sheathing|beam|waler'), sym: 'w<sub>Schalhaut</sub>, w<sub>Träger</sub>, w<sub>Gurt</sub>', en: 'w<sub>sheathing</sub>, w<sub>beam</sub>, w<sub>waler</sub>', keys: ['w_Schalhaut', 'w_Träger', 'w_Tra\u00a8ger', 'w_Gurt', 'w_sheathing', 'w_beam', 'w_waler'], text: T('Durchbiegung der Schalhaut, des Trägers und des Gurts aus den Schritten oben, in mm.', 'Deflection of the sheathing, the beam and the waler from the steps above, in mm.') },
  { re: ix('s', 'zul|lim'), sym: 's<sub>zul</sub>', en: 's<sub>lim</sub>', text: T('Zulässiges Stichmass: so weit darf die Betonfläche insgesamt von der Ebene abweichen, in mm.', 'Permissible deviation: how far the concrete surface may deviate from flat in total, in mm.') },
];

// Auftrieb
const BUOYANCY = [
  { re: alone('V'), sym: 'V', text: T('Verdrängtes Volumen: Volumen der Teile, die im Medium liegen, in m³.', 'Displaced volume: volume of the parts lying in the medium, in m³.') },
  { re: alone('D'), sym: 'D', text: T('Aussendurchmesser des Rohrs, in m.', 'Outside diameter of the pipe, in m.') },
  { re: alone('l'), sym: 'l', text: T('Länge der Teile, in m.', 'Length of the parts, in m.') },
  { re: alone('n'), sym: 'n', text: T('Anzahl gleicher Teile.', 'Number of identical parts.') },
  { re: alone('[bh]'), sym: 'b, h', text: T('Breite und Höhe des Querschnitts eines Kastens, in m.', 'Width and depth of the cross-section of a box, in m.') },
  { re: alone('\\\\gamma'), sym: 'γ', text: T('Wichte des Mediums (Frischbeton oder Wasser), in kN/m³.', 'Unit weight of the medium (fresh concrete or water), in kN/m³.') },
  { re: ix('F', 'A'), sym: 'F<sub>A</sub>', text: T('Auftrieb: Gewicht des verdrängten Mediums, γ · V, in kN.', 'Uplift: weight of the displaced medium, γ · V, in kN.') },
  { re: new RegExp(`${PRE}${OUT}g_\\{\\d`), sym: 'g<sub>1</sub>, g<sub>2</sub>', keys: [/^g_\d+$/], text: T('Eigengewicht des Teils je m (bei Angabe als Volumen je Stück): kg mal 9.81 / 1000, in kN/m bzw. kN.', 'Self-weight of the part per m (for a part given by volume, per piece): kg times 9.81 / 1000, in kN/m or kN.') },
  { re: new RegExp(`${PRE}${OUT}G_\\{\\d|${one('G')}`), sym: 'G<sub>1</sub>, G', keys: [/^G_\d+$/, 'G'], text: T('Eigengewicht der Teile, in kN; G ist die Summe.', 'Self-weight of the parts, in kN; G is the sum.') },
  { re: ix('F', 'res'), sym: 'F<sub>res</sub>', text: T('Resultierende nach oben: Auftrieb mal γ<sub>A</sub> minus Eigengewicht mal γ<sub>G</sub>, in kN. Positiv heisst: Die Teile schwimmen auf und müssen gehalten werden.', 'Upward resultant: uplift times γ<sub>A</sub> minus self-weight times γ<sub>G</sub>, in kN. Positive means the parts float up and must be held down.') },
  { re: ix('\\\\gamma', 'A|G'), sym: 'γ<sub>A</sub>, γ<sub>G</sub>', text: T('Lastbeiwerte für den Auftrieb (ungünstig) und das Eigengewicht (günstig). Vorgabe nach DIN 1054 (Aufschwimmen, Bauzustand): γ<sub>A</sub> = 1.30 im Frischbeton (veränderliche Einwirkung), 1.05 im Wasser, γ<sub>G</sub> = 0.95.', 'Load factors for the uplift (unfavourable) and the self-weight (favourable). Default to DIN 1054 (uplift, construction stage): γ<sub>A</sub> = 1.30 in fresh concrete (variable action), 1.05 in water, γ<sub>G</sub> = 0.95.') },
  { re: ix('n', 'erf|req'), sym: 'n<sub>erf</sub>', en: 'n<sub>req</sub>', text: T('Nötige Anzahl Halterungen: F<sub>res</sub> / F<sub>zul</sub>, aufgerundet.', 'Required number of hold-downs: F<sub>res</sub> / F<sub>lim</sub>, rounded up.') },
  { re: ix('F', 'zul|lim'), sym: 'F<sub>zul</sub>', en: 'F<sub>lim</sub>', text: T('Zulässige Last je Halterung (Gebrauchslast laut Hersteller, nicht Bruchlast), in kN.', 'Permissible load per hold-down (working load from the manufacturer, not breaking load), in kN.') },
  { re: alone('e'), sym: 'e', text: T('Grösster Abstand der Halterungen entlang der Teile, in m.', 'Largest spacing of the hold-downs along the parts, in m.') },
];

// Grabenverbau: Erddruck, Wand, Longarine, Spriess (Stahl, Holz, Kanalstrebe), Baugrube, Grundbruch, Verbaubox
const TRENCH = [
  { re: alone('\\\\varphi'), sym: 'φ', text: T('Reibungswinkel des Bodens: je grösser, desto weniger drückt der Boden gegen die Wand.', 'Friction angle of the soil: the larger it is, the less the soil presses against the wall.') },
  { re: ix('K', 'ah'), sym: 'K<sub>ah</sub>', text: T('Beiwert des aktiven Erddrucks (waagrecht): welcher Anteil des Bodengewichts als Druck auf die Wand wirkt.', 'Coefficient of active earth pressure (horizontal): the share of the soil weight that acts as pressure on the wall.') },
  { re: alone('\\\\gamma'), sym: 'γ', text: T('Wichte des Bodens, in kN/m³.', 'Unit weight of the soil, in kN/m³.') },
  { re: alone('h'), sym: 'h', text: T('Tiefe des Grabens bzw. der Baugrube ab Gelände, in m.', 'Depth of the trench or pit below ground level, in m.') },
  { re: alone('p'), sym: 'p', text: T('Auflast auf dem Gelände neben dem Graben (Fahrzeuge, Lager), in kN/m².', 'Surcharge on the ground beside the trench (vehicles, storage), in kN/m².') },
  { re: ix('e', 'ah'), sym: 'e<sub>ah</sub>', text: T('Erddruck nach Lehmann: über die ganze Tiefe gleich gross (Rechteck), in kN/m².', 'Earth pressure after Lehmann: equal over the full depth (rectangle), in kN/m².') },
  { re: ix('E', 'ah'), sym: 'E<sub>ah</sub>', text: T('Erddruckkraft je m Wand: Fläche des Rechtecks e<sub>ah</sub> · h, in kN/m.', 'Earth pressure force per m of wall: area of the rectangle e<sub>ah</sub> · h, in kN/m.') },
  { re: ix('b', 'T'), sym: 'b<sub>T</sub>', text: T('Trägerabstand der Rühlwand: Jeder Träger nimmt den Erddruck dieser Breite auf, in m.', 'Spacing of the soldier piles: each pile carries the earth pressure of this width, in m.') },
  { re: new RegExp(lvl('R')), sym: 'R<sub>A</sub>, R<sub>B</sub>', keys: [/^R_[A-Z]$/], text: T('Lagerkraft der Wand an der Longarine A, B, … (Lagen von oben gezählt), je m Wand bzw. je Rühlwandträger; R<sub>F</sub>: Lagerkraft am Fuss an der Sohle.', 'Reaction of the wall at waler A, B, … (levels counted from the top), per m of wall or per soldier pile; R<sub>F</sub>: reaction at the toe at the base.') },
  { re: ix('M', 'F'), sym: 'M<sub>F</sub>', text: T('Einspannmoment am Fuss des Rühlwandträgers (an der Sohle eingespannt), in kNm.', 'Fixed-end moment at the toe of the soldier pile (fixed at the base), in kNm.') },
  { re: ix('M', '\\\\max'), sym: 'M<sub>max</sub>', text: T('Grösstes Biegemoment (Betrag) in der Wand bzw. in der Longarine.', 'Largest bending moment (magnitude) in the wall or in the waler.') },
  { re: ix('V', '\\\\max'), sym: 'V<sub>max</sub>', text: T('Grösste Querkraft in der Wand, je m Wand bzw. je Träger.', 'Largest shear force in the wall, per m of wall or per pile.') },
  { re: ix('W', 'erf|req'), sym: 'W<sub>erf</sub>', en: 'W<sub>req</sub>', text: T('Nötiges Widerstandsmoment: γ<sub>M</sub> · M<sub>d</sub> / f<sub>y</sub> (elastisch).', 'Required section modulus: γ<sub>M</sub> · M<sub>d</sub> / f<sub>y</sub> (elastic).') },
  { re: new RegExp(`${PRE}${OUT}f_(?:y|\\{y\\})(?![A-Za-z0-9,{])`), sym: 'f<sub>y</sub>', text: T('Fliessgrenze des Stahls (charakteristisch), in N/mm², z. B. S355: 355.', 'Yield strength of the steel (characteristic), in N/mm², e.g. S355: 355.') },
  { re: ix('W', 'Profil|section'), sym: 'W<sub>Profil</sub>', en: 'W<sub>section</sub>', text: T('Widerstandsmoment eines einzelnen Profils; geteilt durch seine Baubreite b gibt es den Wert je m Wand.', 'Section modulus of a single section; divided by its width b it gives the value per m of wall.') },
  { re: ix('W', 'y'), sym: 'W<sub>y</sub>', text: T('Widerstandsmoment um die starke Achse y (Profiltabelle), in cm³.', 'Section modulus about the strong axis y (section table), in cm³.') },
  { re: new RegExp(lvl('[qF]')), sym: 'q<sub>B</sub>, F<sub>B</sub>', keys: [/^[qF]_[A-Z]$/], text: T('Last auf die Longarine der Lage A, B, …: Lagerkraft der Wand in dieser Lage, als Streckenlast in kN/m (Dielen) bzw. als Einzellast je Träger in kN (Rühlwand).', 'Load on the waler of level A, B, …: reaction of the wall at this level, as a line load in kN/m (sheets) or as a point load per pile in kN (soldier pile wall).') },
  { re: alone('R'), sym: 'R', text: T('Grösste Lagerkraft der Longarine an einem Spriess bzw. an einer Steife, in kN.', 'Largest reaction of the waler at a strut or raker, in kN.') },
  { re: new RegExp(`${one('N')}|${lvl('N')}`), sym: 'N, N<sub>A</sub>', keys: ['N', /^N_[A-Z]$/], text: T('Normalkraft (Druck) im Spriess bzw. in der Steife, charakteristisch, in kN; N<sub>A</sub>: in der Steife der Lage A.', 'Axial force (compression) in the strut or raker, characteristic, in kN; N<sub>A</sub>: in the raker of level A.') },
  { re: alone('V'), sym: 'V', text: T('Senkrechter Anteil der Kraft im geneigten Spriess bzw. in der Steife, in kN.', 'Vertical component of the force in the inclined strut or raker, in kN.') },
  { re: alone('\\\\alpha'), sym: 'α', text: T('Neigung des Spriesses bzw. der Steifen gegen die Waagrechte. In der Zeile mit der Knickkurve (Kurve c: α = 0.49) dagegen der Imperfektionsbeiwert: wie stark echte Stäbe von der Geraden abweichen.', 'Inclination of the strut or rakers to the horizontal. In the line with the buckling curve (curve c: α = 0.49), however, the imperfection factor: how much real members deviate from straight.') },
  { re: ix('N', 'd'), sym: 'N<sub>d</sub>', text: T('Bemessungswert der Normalkraft (mit γ<sub>F</sub>): Druck im Spriess bzw. in der Steife; beim Sohldruck die senkrechte Last γ<sub>F</sub> · (G + V) auf die Sohlfläche.', 'Design value of the axial force (with γ<sub>F</sub>): compression in the strut or raker; for the bearing pressure the vertical load γ<sub>F</sub> · (G + V) on the base.') },
  { re: alone('A'), sym: 'A', text: T('Querschnittsfläche des Spriesses bzw. der Steife.', 'Cross-sectional area of the strut or raker.') },
  { re: ix('A', 'eff'), sym: 'A<sub>eff</sub>', text: T('Wirksame Fläche dünnwandiger Querschnitte (Querschnittsklasse 4): ohne die Teile, die örtlich ausbeulen.', 'Effective area of thin-walled sections (cross-section class 4): without the parts that buckle locally.') },
  { re: ix('l', 'K'), sym: 'l<sub>K</sub>', text: T('Knicklänge: Länge, über die der Spriess bzw. die Steife seitlich ausknicken kann, in m.', 'Buckling length: length over which the strut or raker can buckle sideways, in m.') },
  { re: alone('i'), sym: 'i', text: T('Trägheitsradius: wie weit die Fläche im Mittel von der Achse entfernt liegt. Kleines i heisst: knickt leicht.', 'Radius of gyration: how far the area lies from the axis on average. A small i means: buckles easily.') },
  { re: /(?<!\\bar\s?)\\lambda_\{?K/, sym: 'λ<sub>K</sub>', text: T('Schlankheit: Knicklänge geteilt durch Trägheitsradius. Lange, dünne Stäbe knicken eher.', 'Slenderness: buckling length divided by radius of gyration. Long, thin members buckle more easily.') },
  { re: ix('\\\\lambda', 'E'), sym: 'λ<sub>E</sub>', text: T('Euler-Schlankheit π · √(E / f<sub>y</sub>): Bei ihr wäre die Knickspannung gerade gleich der Fliessgrenze.', 'Euler slenderness π · √(E / f<sub>y</sub>): at this slenderness the buckling stress would just equal the yield strength.') },
  { re: /\\bar\s*\{?\\lambda\}?_\{?K/, sym: 'λ̄<sub>K</sub>', text: T('Bezogene Schlankheit λ<sub>K</sub> / λ<sub>E</sub>: bis 0.2 mindert das Knicken nichts ab.', 'Relative slenderness λ<sub>K</sub> / λ<sub>E</sub>: up to 0.2 buckling causes no reduction.') },
  { re: ix('\\\\chi', 'K'), sym: 'χ<sub>K</sub>', text: T('Abminderungsfaktor fürs Knicken (0 bis 1) nach der Knickkurve: der Anteil der vollen Tragkraft A · f<sub>y</sub>, der bleibt.', 'Reduction factor for buckling (0 to 1) from the buckling curve: the share of the full capacity A · f<sub>y</sub> that remains.') },
  { re: ix('N', 'K,Rd'), sym: 'N<sub>K,Rd</sub>', text: T('Knickwiderstand des Spriesses bzw. der Steife (Bemessungswert), in kN.', 'Buckling resistance of the strut or raker (design value), in kN.') },
  { re: ix('N', 'Rd'), sym: 'N<sub>Rd</sub>', text: T('Druckwiderstand (Bemessungswert), in kN: beim Stahl ohne Knicken A · f<sub>y</sub> / γ<sub>M</sub>, beim Holz mit dem Knickbeiwert k<sub>c</sub>.', 'Compression resistance (design value), in kN: for steel without buckling A · f<sub>y</sub> / γ<sub>M</sub>, for timber with the buckling factor k<sub>c</sub>.') },
  // Eigengewicht des Spriesses: Druck und Biegung (EN 1993-1-1, 6.3.3 mit Anhang B; Holz EN 1995-1-1, 6.3.2)
  { re: ix('M', 'Ed'), sym: 'M<sub>Ed</sub>', text: T('Bemessungsmoment aus dem Eigengewicht des Spriesses bzw. der Steife: γ<sub>G</sub> · g · L² / 8, in kNm.', 'Design moment from the self-weight of the strut or raker: γ<sub>G</sub> · g · L² / 8, in kNm.') },
  { re: ix('\\\\gamma', 'G'), sym: 'γ<sub>G</sub>', text: T('Teilbeiwert für ständige Lasten (Eigengewicht), 1.35 nach EN 1990.', 'Partial factor for permanent loads (self-weight), 1.35 to EN 1990.') },
  { re: alone('g'), sym: 'g', text: T('Eigengewicht des Spriesses bzw. der Steife je m, in kN/m.', 'Self-weight of the strut or raker per m, in kN/m.') },
  { re: ix('N', 'Rk'), sym: 'N<sub>Rk</sub>', text: T('Charakteristischer Druckwiderstand des Querschnitts: A · f<sub>y</sub> (Klasse 4: A<sub>eff</sub> · f<sub>y</sub>), in kN.', 'Characteristic compression resistance of the section: A · f<sub>y</sub> (class 4: A<sub>eff</sub> · f<sub>y</sub>), in kN.') },
  { re: ix('M', 'Rk|y,Rk|z,Rk'), sym: 'M<sub>Rk</sub>, M<sub>y,Rk</sub>, M<sub>z,Rk</sub>', text: T('Charakteristischer Biegewiderstand: W · f<sub>y</sub> um die starke Achse y bzw. die schwache Achse z, in kNm.', 'Characteristic bending resistance: W · f<sub>y</sub> about the strong axis y or the weak axis z, in kNm.') },
  { re: ix('W', 'pl|el'), sym: 'W<sub>pl</sub>, W<sub>el</sub>', text: T('Plastisches bzw. elastisches Widerstandsmoment (Querschnittsklasse 1–2 plastisch, 3–4 elastisch).', 'Plastic or elastic section modulus (cross-section class 1–2 plastic, 3–4 elastic).') },
  { re: alone('\\\\chi'), sym: 'χ', text: T('Abminderungsfaktor fürs Knicken (0 bis 1) nach der Knickkurve.', 'Reduction factor for buckling (0 to 1) from the buckling curve.') },
  { re: ix('\\\\chi', 'y|z'), sym: 'χ<sub>y</sub>, χ<sub>z</sub>', text: T('Abminderungsfaktor fürs Knicken um die starke Achse y bzw. die schwache Achse z.', 'Reduction factor for buckling about the strong axis y or the weak axis z.') },
  { re: alone('n'), sym: 'n', text: T('Ausnutzung durch die Druckkraft allein, mit Knicken: N<sub>d</sub> / (χ · N<sub>Rk</sub> / γ<sub>M</sub>).', 'Utilisation by the compression force alone, with buckling: N<sub>d</sub> / (χ · N<sub>Rk</sub> / γ<sub>M</sub>).') },
  { re: ix('n', 'y|z'), sym: 'n<sub>y</sub>, n<sub>z</sub>', text: T('Ausnutzung durch die Druckkraft allein beim Knicken um y bzw. z: N<sub>d</sub> / (χ · N<sub>Rk</sub> / γ<sub>M</sub>).', 'Utilisation by the compression force alone for buckling about y or z: N<sub>d</sub> / (χ · N<sub>Rk</sub> / γ<sub>M</sub>).') },
  { re: ix('k', 'yy|yz|zy|zz'), sym: 'k<sub>yy</sub>, k<sub>yz</sub>, k<sub>zy</sub>, k<sub>zz</sub>', text: T('Interaktionsbeiwerte nach EN 1993-1-1, Anhang B: wie stark die Druckkraft die Biegung verstärkt.', 'Interaction factors to EN 1993-1-1, Annex B: how much the compression force amplifies the bending.') },
  { re: ix('C', 'm'), sym: 'C<sub>m</sub>', text: T('Momentenbeiwert für die Form der Momentenlinie, 0.95 bei Gleichstreckenlast (Anhang B, Tab. B.3).', 'Equivalent moment factor for the shape of the moment diagram, 0.95 for a uniform load (Annex B, Tab. B.3).') },
  { re: ix('M', 'cr'), sym: 'M<sub>cr</sub>', text: T('Ideales Kippmoment des Spriesses mit Steg senkrecht (C<sub>1</sub> = 1.13), in kNm.', 'Elastic critical moment for lateral-torsional buckling of the strut with the web vertical (C<sub>1</sub> = 1.13), in kNm.') },
  { re: /\\bar\s*\{?\\lambda\}?_\{?LT/, sym: 'λ̄<sub>LT</sub>', text: T('Bezogene Schlankheit fürs Kippen: √(M<sub>Rk</sub> / M<sub>cr</sub>).', 'Relative slenderness for lateral-torsional buckling: √(M<sub>Rk</sub> / M<sub>cr</sub>).') },
  { re: ix('\\\\chi', 'LT'), sym: 'χ<sub>LT</sub>', text: T('Abminderungsfaktor fürs Kippen (0 bis 1).', 'Reduction factor for lateral-torsional buckling (0 to 1).') },
  { re: ix('\\\\sigma', 'c,0,d|m,d'), sym: 'σ<sub>c,0,d</sub>, σ<sub>m,d</sub>', text: T('Druck- bzw. Biegespannung im Holzspriess (Bemessungswert), in N/mm².', 'Compressive or bending stress in the timber strut (design value), in N/mm².') },
  { re: ix('f', 'm,d|m,k'), sym: 'f<sub>m,d</sub>, f<sub>m,k</sub>', text: T('Biegefestigkeit des Holzes, Bemessungswert k<sub>mod</sub> · f<sub>m,k</sub> / γ<sub>M</sub> bzw. charakteristisch (C24: 24), in N/mm².', 'Bending strength of the timber, design value k<sub>mod</sub> · f<sub>m,k</sub> / γ<sub>M</sub> or characteristic (C24: 24), in N/mm².') },
  // Holz
  { re: alone('d'), sym: 'd', text: T('Durchmesser des Rundholzes, in cm.', 'Diameter of the round timber, in cm.') },
  { re: alone('\\\\lambda'), sym: 'λ', text: T('Schlankheit des Holzspriesses: Knicklänge l<sub>K</sub> geteilt durch i.', 'Slenderness of the timber strut: buckling length l<sub>K</sub> divided by i.') },
  { re: ix('\\\\lambda', 'rel'), sym: 'λ<sub>rel</sub>', keys: ['λ_rel', 'λ_rel2'], text: T('Bezogene Schlankheit beim Holz: λ / π · √(f<sub>c,0,k</sub> / E<sub>0,05</sub>). Bis 0.3 knickt nichts (k<sub>c</sub> = 1).', 'Relative slenderness for timber: λ / π · √(f<sub>c,0,k</sub> / E<sub>0,05</sub>). Up to 0.3 there is no buckling (k<sub>c</sub> = 1).') },
  { re: ix('f', 'c,0,k'), sym: 'f<sub>c,0,k</sub>', text: T('Druckfestigkeit des Holzes längs zur Faser, charakteristisch, in N/mm² (C24: 21).', 'Compressive strength of the timber parallel to the grain, characteristic, in N/mm² (C24: 21).') },
  { re: ix('E', '0,05'), sym: 'E<sub>0,05</sub>', text: T('E-Modul des Holzes längs zur Faser, unterer Wert (5-%-Fraktile), in N/mm².', 'Modulus of elasticity of the timber parallel to the grain, lower value (5 % fractile), in N/mm².') },
  { re: ix('\\\\beta', 'c'), sym: 'β<sub>c</sub>', text: T('Imperfektionsbeiwert beim Holz: berücksichtigt, dass ein Holzstab nie ganz gerade ist (Vollholz 0.2).', 'Imperfection factor for timber: accounts for a timber member never being quite straight (solid timber 0.2).') },
  { re: alone('k'), sym: 'k', text: T('Hilfswert, um k<sub>c</sub> auszurechnen.', 'Auxiliary value for calculating k<sub>c</sub>.') },
  { re: ix('k', 'c'), sym: 'k<sub>c</sub>', text: T('Knickbeiwert beim Holz (0 bis 1): so viel der Druckfestigkeit bleibt wegen des Knickens.', 'Buckling factor for timber (0 to 1): the share of the compressive strength that remains because of buckling.') },
  { re: ix('f', 'c,0,d'), sym: 'f<sub>c,0,d</sub>', text: T('Druckfestigkeit längs zur Faser, Bemessungswert k<sub>mod</sub> · f<sub>c,0,k</sub> / γ<sub>M</sub>, in N/mm².', 'Compressive strength parallel to the grain, design value k<sub>mod</sub> · f<sub>c,0,k</sub> / γ<sub>M</sub>, in N/mm².') },
  { re: ix('s', 'k'), sym: 's<sub>k</sub>', text: T('Knicklänge in der Tabelle der DIN 4124, in m.', 'Buckling length in the DIN 4124 table, in m.') },
  // Kanalstrebe und Streben der Verbaubox
  { re: ix('h', 'L'), sym: 'h<sub>L</sub>', text: T('Profilhöhe der Longarine: um sie ist die Strebe auf jeder Seite kürzer als die lichte Grabenbreite, in m.', 'Section depth of the waler: the strut is shorter than the clear trench width by this amount on each side, in m.') },
  { re: alone('L'), sym: 'L', text: T('Länge des Spriesses bzw. der Kanalstrebe von Anlagefläche zu Anlagefläche (Steife: von der Longarine zum Fundament), in m.', 'Length of the strut or trench strut from bearing face to bearing face (raker: from the waler to the footing), in m.') },
  { re: ix('F', 'zul|lim'), sym: 'F<sub>zul</sub>', en: 'F<sub>lim</sub>', text: T('Zulässige Druckkraft (Gebrauchslast) der Strebe nach Hersteller, in kN; die Sicherheit steckt schon drin. Bei der Kanalstrebe der kleinere der Werte am kurzen und am langen Ende.', 'Permissible compression (working load) of the strut according to the manufacturer, in kN; the safety is already included. For the trench strut the smaller of the values at the short and the long end.') },
  // Baugrube: Schrägsteifen und Fundamente
  { re: ix('l', 'F'), sym: 'l<sub>F</sub>', text: T('Länge des Fundaments in Richtung der Steife, in m.', 'Length of the footing in the direction of the raker, in m.') },
  { re: ix('b', 'F'), sym: 'b<sub>F</sub>', text: T('Breite des Fundaments längs der Wand, in m.', 'Width of the footing along the wall, in m.') },
  { re: ix('d', 'F'), sym: 'd<sub>F</sub>', text: T('Höhe des Fundaments, in m.', 'Height of the footing, in m.') },
  { re: ix('t', 'F'), sym: 't<sub>F</sub>', keys: ['t_F', 't_F2'], text: T('Einbindung: so tief reicht das Fundament unter die Sohle, in m.', 'Embedment: how far the footing reaches below the base, in m.') },
  { re: ix('h', 's'), sym: 'h<sub>s</sub>', text: T('Oberkante des Fundaments über der Sohle: d<sub>F</sub> − t<sub>F</sub>, in m.', 'Top of the footing above the base: d<sub>F</sub> − t<sub>F</sub>, in m.') },
  { re: ix('L', 's'), sym: 'L<sub>s</sub>', text: T('Länge der Lagerfläche rechtwinklig zur Steife (Annahme der App: Profilhöhe plus 0.10 m je Seite), in m.', 'Length of the bearing face perpendicular to the raker (app assumption: section depth plus 0.10 m on each side), in m.') },
  { re: ix('h', 'Steife|raker'), sym: 'h<sub>Steife</sub>', en: 'h<sub>raker</sub>', text: T('Profilhöhe der Steife, in m.', 'Section depth of the raker, in m.') },
  { re: ix('h', 'Longarine|waler'), sym: 'h<sub>Longarine</sub>', en: 'h<sub>waler</sub>', text: T('Profilhöhe der Longarine, in m.', 'Section depth of the waler, in m.') },
  { re: ix('x', '0'), sym: 'x<sub>0</sub>', text: T('Abstand des Steifenkopfs von der Wand: Er sitzt vor der Longarine, in m.', 'Distance of the raker head from the wall: it sits in front of the waler, in m.') },
  { re: ix('y', 'P'), sym: 'y<sub>P</sub>', text: T('Höhe des Fusspunkts der Steife (Mitte der Lagerfläche) über der Sohle, in m.', 'Height of the foot point of the raker (centre of the bearing face) above the base, in m.') },
  { re: new RegExp(`${lvl('c')}|${PRE}${OUT}c_\\{\\\\max\\}`), sym: 'c<sub>A</sub>, c<sub>max</sub>', keys: [/^c_[A-Z]$/, 'c_max'], text: T('Abstand von der Wand bis zur wandseitigen Vorderkante des Fundaments der Steife A, B, …; c<sub>max</sub>: der grösste, in m.', 'Distance from the wall to the front edge (facing the wall) of the footing of raker A, B, …; c<sub>max</sub>: the largest, in m.') },
  { re: alone('B'), sym: 'B', text: T('Breite der Baugrube: so viel Platz haben die Fundamente, in m.', 'Width of the pit: the space available for the footings, in m.') },
  { re: new RegExp(lvl('z')), sym: 'z<sub>A</sub>', keys: [/^z_[A-Z]$/], text: T('Tiefe der Longarine A, B, … unter Gelände, in m.', 'Depth of waler A, B, … below ground level, in m.') },
  { re: alone('G'), sym: 'G', text: T('Eigengewicht des Betonfundaments, in kN.', 'Self-weight of the concrete footing, in kN.') },
  { re: ix('\\\\gamma', 'c'), sym: 'γ<sub>c</sub>', text: T('Wichte des Betons des Fundaments, in kN/m³.', 'Unit weight of the concrete of the footing, in kN/m³.') },
  { re: alone('\\\\delta'), sym: 'δ', text: T('Reibungswinkel in der Sohlfuge zwischen Fundament und Boden.', 'Friction angle in the base joint between footing and soil.') },
  { re: ix('\\\\varphi', 'cv'), sym: 'φ<sub>cv</sub>', text: T('Reibungswinkel des Bodens im kritischen Zustand (nach grosser Verformung); bei dichtem Boden kleiner als der Spitzenwert φ.', 'Friction angle of the soil in the critical state (after large deformation); for dense soil smaller than the peak value φ.') },
  { re: ix('K', 'p'), sym: 'K<sub>p</sub>', text: T('Beiwert des passiven Erddrucks (Erdwiderstand): so viel stärker hält der Boden dagegen, wenn das Fundament gegen ihn geschoben wird.', 'Coefficient of passive earth pressure: how much more strongly the soil resists when the footing is pushed against it.') },
  { re: ix('E', 'p'), sym: 'E<sub>p</sub>', text: T('Erdwiderstand vor dem eingebundenen Teil des Fundaments, in kN.', 'Passive earth resistance in front of the embedded part of the footing, in kN.') },
  { re: alone('H'), sym: 'H', text: T('Waagrechte Kraft der Steife auf das Fundament, in kN.', 'Horizontal force of the raker on the footing, in kN.') },
  { re: new RegExp(`${PRE}${OUT}R_\\{\\\\max,`), sym: 'R<sub>max,A</sub>', keys: [/^R_max,[A-Z]$/], text: T('Grösste Lagerkraft der Longarine an einer Steife der Lage A, B, …, in kN.', 'Largest reaction of the waler at a raker of level A, B, …, in kN.') },
  { re: ix('H', 'd'), sym: 'H<sub>d</sub>', text: T('Bemessungswert der waagrechten Kraft: γ<sub>F</sub> · H, in kN.', 'Design value of the horizontal force: γ<sub>F</sub> · H, in kN.') },
  { re: ix('R', 'h,d'), sym: 'R<sub>h,d</sub>', text: T('Gleitwiderstand des Fundaments (Bemessungswert): Reibung in der Sohlfuge und, wenn angesetzt, Erdwiderstand, je durch ihren Teilbeiwert geteilt, in kN.', 'Sliding resistance of the footing (design value): friction in the base joint and, if included, passive resistance, each divided by its partial factor, in kN.') },
  { re: ix('\\\\gamma', 'R,h|R,e'), sym: 'γ<sub>R,h</sub>, γ<sub>R,e</sub>', text: T('Teilbeiwerte für den Gleitwiderstand (γ<sub>R,h</sub>) und den Erdwiderstand (γ<sub>R,e</sub>): durch sie wird geteilt.', 'Partial factors for the sliding resistance (γ<sub>R,h</sub>) and the passive resistance (γ<sub>R,e</sub>): the resistances are divided by them.') },
  { re: ix('y', 'F'), sym: 'y<sub>F</sub>', text: T('Höhe des Lastangriffs der Steife über der Sohlfuge, in m.', 'Height at which the raker load acts above the base joint, in m.') },
  { re: ix('x', 'F'), sym: 'x<sub>F</sub>', text: T('Abstand des Lastangriffs der Steife von der Mitte der Sohlfläche zur Wand hin, in m.', 'Distance of the raker load from the centre of the base towards the wall, in m.') },
  { re: alone('M'), sym: 'M', text: T('Moment um die Mitte der Sohlfläche, in kNm.', 'Moment about the centre of the base, in kNm.') },
  { re: alone('e'), sym: 'e', text: T('Ausmitte: Abstand der resultierenden Kraft von der Mitte der Sohlfläche, in m. Bis l<sub>F</sub>/6 bleibt die ganze Sohle unter Druck.', 'Eccentricity: distance of the resultant force from the centre of the base, in m. Up to l<sub>F</sub>/6 the whole base stays in compression.') },
  { re: ix('\\\\sigma', '\\\\max'), sym: 'σ<sub>max</sub>', text: T('Grösste Sohlspannung unter dem Fundament, in kN/m².', 'Largest base pressure under the footing, in kN/m².') },
  { re: ix('\\\\sigma', 'R,d'), sym: 'σ<sub>R,d</sub>', text: T('Sohlwiderstand: so viel Sohlspannung trägt der Boden (Bemessungswert, z. B. aus dem Baugrundgutachten), in kN/m².', 'Bearing resistance: the base pressure the soil can carry (design value, e.g. from the geotechnical report), in kN/m².') },
  { re: ix('e', '1'), sym: 'e<sub>1</sub>', text: T('Anteil des Erddrucks aus dem Gewicht des Bodens (ohne Auflast), in kN/m²: Er gilt als ständige Last, die Auflast als veränderliche.', 'Part of the earth pressure from the weight of the soil (without surcharge), in kN/m²: it counts as a permanent load, the surcharge as a variable one.') },
  { re: ix('[HV]', 'G'), sym: 'H<sub>G</sub>, V<sub>G</sub>', text: T('Ständiger Anteil der waagrechten bzw. senkrechten Kraft der Steife auf das Fundament (aus dem Erddruck des Bodens allein), in kN.', 'Permanent part of the horizontal or vertical force of the raker on the footing (from the earth pressure of the soil alone), in kN.') },
  { re: ix('e', 'G'), sym: 'e<sub>G</sub>', text: T('Ausmitte unter den ständigen Lasten allein, in m: Bis l<sub>F</sub>/6 bleibt die ganze Sohlfuge unter Druck (keine klaffende Fuge).', 'Eccentricity under the permanent loads alone, in m: up to l<sub>F</sub>/6 the whole base joint stays in compression (no gaping joint).') },
  // Grundbruch nach Skempton
  { re: ix('N', 'c'), sym: 'N<sub>c</sub>', text: T('Tragfähigkeitsbeiwert nach Skempton: 5 · (1 + 0.2 · t/b), höchstens 7.5.', 'Bearing capacity factor after Skempton: 5 · (1 + 0.2 · t/b), at most 7.5.') },
  { re: alone('c'), sym: 'c', text: T('Scherfestigkeit des weichen bindigen Bodens unter der Sohle, in kN/m².', 'Shear strength of the soft cohesive soil below the base, in kN/m².') },
  { re: alone('t'), sym: 't', text: T('Tiefe der Sohle unter Gelände (hier t = h), in m.', 'Depth of the base below ground level (here t = h), in m.') },
  { re: alone('F'), sym: 'F', text: T('Sicherheit gegen Grundbruch: haltender Anteil N<sub>c</sub> · c geteilt durch den treibenden γ · t + p − q.', 'Safety against base heave: resisting term N<sub>c</sub> · c divided by the driving term γ · t + p − q.') },
  { re: ix('F', 'erf|req'), sym: 'F<sub>erf</sub>', en: 'F<sub>req</sub>', text: T('Geforderte Sicherheit gegen Grundbruch (Eingabe).', 'Required safety against base heave (input).') },
  // Verbaubox
  { re: ix('e', 'd'), sym: 'e<sub>d</sub>', text: T('Bemessungswert des Erddrucks auf die Platte: γ<sub>F</sub> · e<sub>ah</sub>, in kN/m².', 'Design value of the earth pressure on the plate: γ<sub>F</sub> · e<sub>ah</sub>, in kN/m².') },
  { re: ix('R', 'k'), sym: 'R<sub>k</sub>', text: T('Charakteristischer Widerstand der Platte nach der Tabelle des Herstellers: so viel Erddruck trägt sie, in kN/m².', 'Characteristic resistance of the plate from the manufacturer’s table: the earth pressure it can carry, in kN/m².') },
  { re: new RegExp(`${PRE}${OUT}(?:L_\\{?c|h_\\{?c)(?![A-Za-z0-9,])`), sym: 'L<sub>c</sub>, h<sub>c</sub>', text: T('Rohrdurchlasslänge und Rohrdurchlasshöhe nach der Tabelle des Herstellers, in m: so lang und so hoch ist der freie Durchgang für Rohre in der Box.', 'Pipe clearance length and pipe clearance height from the manufacturer’s table, in m: the length and height of the free passage for pipes through the box.') },
];

// In allen Bereichen gleich: Lastbeiwert, Widerstandsbeiwert, Holzbeiwert, Bemessungsmoment, Widerstandsmoment
const COMMON = [
  { re: ix('\\\\gamma', 'F'), sym: 'γ<sub>F</sub>', text: T('Lastbeiwert: macht aus der charakteristischen Last den Bemessungswert (hier meist 1.5).', 'Load factor: turns the characteristic load into the design value (usually 1.5 here).') },
  { re: ix('\\\\gamma', 'M'), sym: 'γ<sub>M</sub>', text: T('Widerstandsbeiwert des Baustoffs: durch ihn wird die Festigkeit geteilt (Sicherheit auf der Seite des Materials).', 'Partial factor for the material: the strength is divided by it (safety on the resistance side).') },
  { re: ix('k', 'mod'), sym: 'k<sub>mod</sub>', text: T('Modifikationsbeiwert für Holz und Holzwerkstoffe: berücksichtigt Feuchte und Dauer der Last (unter 1: Festigkeit abgemindert).', 'Modification factor for timber and wood-based panels: accounts for moisture and load duration (below 1: strength reduced).') },
  { re: ix('M', 'd'), sym: 'M<sub>d</sub>', text: T('Bemessungsmoment: grösstes Biegemoment mit Lastbeiwert γ<sub>F</sub>.', 'Design moment: largest bending moment including the load factor γ<sub>F</sub>.') },
  { re: alone('W', '(?! = \\\\underline)'), sym: 'W', text: T('Widerstandsmoment des Querschnitts: je grösser, desto kleiner die Biegespannung (σ = M / W).', 'Section modulus: the larger it is, the smaller the bending stress (σ = M / W).') },
];

export const SCHALER_TERMS = [
  ...COMMON,
  ...PRESSURE.map((term) => (term.areas ? term : { ...term, areas: ['pressure'] })),
  ...BUOYANCY.map((term) => ({ ...term, areas: ['buoyancy'] })),
  ...TRENCH.map((term) => ({ ...term, areas: ['trench'] })),
];

const AREAS = ['pressure', 'buoyancy', 'trench'];
const cache = new Map();

// Liste für model.mode ('pressure', 'buoyancy', 'trench'; Unbekanntes wie 'pressure'), einmal gebildet
export function termsFor(mode) {
  const area = AREAS.includes(mode) ? mode : 'pressure';
  if (!cache.has(area)) cache.set(area, SCHALER_TERMS.filter((term) => !term.areas || term.areas.includes(area)));
  return cache.get(area);
}

// Index als Text für den Kasten lesbar machen (F_{\text{zul}} → F_{zul}, a_{L,\text{erf}} → a_{L,erf}); Farben weg
export const liftTex = (html) => String(html).replace(/(_\{|(?<!\\),\s*(?:\\,\s*)?)\\text\{([^{}]*)\}/g, '$1$2').replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, '');

// Kasten „Begriffe“ in jeden Schritt: vor die erste „Warum?“-Box, sonst ans Ende; jedes Zeichen nur beim ersten Mal
export function withTerms(html, terms) {
  const seen = new Set();
  return String(html).replace(/<section class="sol-step">[\s\S]*?<\/section>/g, (section) => {
    const box = termsBox(liftTex(section), seen, terms);
    if (!box) return section;
    const at = section.indexOf('<details class="why"');
    return at >= 0 ? section.slice(0, at) + box + section.slice(at) : section.replace(/<\/section>$/, `${box}</section>`);
  });
}
