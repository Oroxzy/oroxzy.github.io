// Erklärmodus „Erklärt“: „Warum?“-Boxen zu den Schritten der Bemessung (Träger und Stütze), gleich in StatiCulator
// Web und BeamSmith Web (Grundregel: gleiche Schritte, gleiche Erklärungen). Der Titel des Schritts wählt die Box,
// x enthält die Werte der Aufgabe. Was nur eine App anbietet (BeamSmith: Profilliste mit Filtern, Eigengewicht-Haken,
// 2x Profil; StatiCulator: Profilreihe, Querschnitt ohne Masse gesucht), gibt die App als eigene Absätze mit
// (x.loadNote, x.pick, x.list) – sie stehen in beiden Apps an derselben Stelle.
// Die Schritte selbst stehen in beam-steps.js und column-steps.js; Schritte, die nur eine App hat (Stütze aus der
// Skizze, Zugstab, Flächenlasten), erklärt die App selbst.
// Sprache: Die Titel kommen deutsch an (die Box wird am deutschen Titel gewählt), übersetzt werden Zusammenfassung
// und Absätze beim Bauen (shared/i18n.js). Die Absätze der Apps (x.loadNote, x.pick, x.list) und die Texte der
// Knicklänge (k.yText, k.zText aus column-check.js) kommen schon übersetzt an; der Name des Feldes der Durchbiegung
// (w.what, deutsch, daran hängt Logik) wird hier übersetzt.
import { why, note } from './steps.js';
import { TERMS, termsBoxOf } from './design-terms.js';
import { fixed, escapeHtml } from './format.js';
import { upFixed, downFixed } from './beam-steps.js';
import { t, t_, tr } from './i18n.js';

const f = (value, digits) => fixed(value, digits);
const kn = (value) => f(value, Math.abs(value) >= 100 ? 1 : 2);
const plainTitle = (title) => String(title).replace(/<[^>]+>/g, '');
const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
// Absätze, die nur eine App hat (why: { app }), z. B. zu ihrer Profilliste
const app = (value) => list(value).filter(Boolean).map((html) => ({ app: html }));

// Auf Modulebene nur markiert, übersetzt beim Verwenden mit t()
// Nachweis-Schritt in „Erklärt“: ein sichtbarer Satz und der Begriff η (Ausnutzung) vor dem Kasten „Wie liest man den
// Nachweis?“ – jeder Schritt hat Satz und Begriffe (Prüfrunde 12.12., X8); η steht sonst nur im Ergebniskopf
function proofIntro() {
  return note(t('Jede Zeile vergleicht Einwirkung und Widerstand: Bis 1.0 ist der Nachweis erfüllt, massgebend ist die grösste Ausnutzung η.'))
    + termsBoxOf(TERMS.filter((term) => term.sym === 'η'));
}

const W_ERF = t_('Aus M<sub>d</sub> ≤ M<sub>Rd</sub> = W·f<sub>y</sub>/γ<sub>M1</sub> folgt W<sub>erf</sub> = M<sub>d</sub>·γ<sub>M1</sub>/f<sub>y</sub>. Einheiten: M<sub>d</sub> in kNcm (kNm × 100), f<sub>y</sub> in kN/cm², dann W in cm³.');
const NOT_CHECKED_BEAM = t_('Nicht untersucht sind Kippen, die Interaktion von Biegung und Querkraft und beim Holz das Kriechen.');

// ---------- Träger ----------

// x: { kind: 'steelBeam' | 'timberBeam', actions: { M, xM, V, xV, gamma, manual }, plastic (gerechneter Widerstand
// plastisch), wBar (Klasse 3 mit W̄_y), axis ('y' | 'z'), sls (Durchbiegung zählt für die Wahl), deflection
// (massgebende Durchbiegung, beam-check.js governingDeflection), b (Holz: Breite in mm), loadNote, pick, list
// (Absätze nur dieser App) }
export function beamWhy(title, x) {
  if (!x || (x.kind !== 'steelBeam' && x.kind !== 'timberBeam')) return '';
  const key = plainTitle(title);
  const steel = x.kind === 'steelBeam';
  const a = x.actions || {};
  const gamma = a.gamma || 1;
  const axis = x.axis || 'y';
  if (key === 'Bemessungsschnittgrössen') {
    const fromSystem = !a.manual && Number.isFinite(a.M);
    return why(t('Welche Schnittgrössen sind massgebend?'), [
      fromSystem
        ? tr`Für die Biegung zählt der grösste Betrag von M – beim Einfeldträger das Feldmoment, beim Durchlaufträger oft das Stützmoment über einem Innenlager (Zug oben), beim Kragarm das Moment an der Einspannung bzw. über dem Lager. Hier |M|<sub>max</sub> = ${kn(Math.abs(a.M))} kNm bei x = ${f(a.xM, 2)} m.`
        : t('Für die Biegung zählt der grösste Betrag von M – beim Einfeldträger das Feldmoment, beim Durchlaufträger oft das Stützmoment über einem Innenlager, beim Kragarm das Moment an der Einspannung. Hier sind M<sub>d</sub> und V<sub>d</sub> von Hand eingegeben.'),
      fromSystem && Number.isFinite(a.V)
        ? tr`Für den Schub der grösste Betrag von V, meist direkt am Lager: hier |V|<sub>max</sub> = ${kn(Math.abs(a.V))} kN bei x = ${f(a.xV, 2)} m.`
        : t('Für den Schub der grösste Betrag von V, meist direkt am Lager.'),
      `${t('Lasten für die Tragsicherheit: q<sub>d</sub> = 1.35·g<sub>k</sub> + 1.5·q<sub>k</sub>. Sind im System schon Bemessungswerte eingegeben, bleibt γ<sub>F</sub> = 1.')}${Math.abs(gamma - 1) > 1e-9 ? ` ${tr`Hier γ<sub>F</sub> = ${f(gamma, 2)}: Die Lasten oben gelten als charakteristisch.`}` : ''}`,
      ...app(x.loadNote),
    ]);
  }
  if (key === 'Durchbiegung') {
    const w = x.deflection;
    return why(t('Warum mit Gebrauchslasten?'), [
      t('Die Durchbiegung ist ein Nachweis der Gebrauchstauglichkeit: charakteristische Lasten ohne γ. Grenzwerte: l/400 für Haupttragelemente (Pfetten, Balkendecken), l/300 für Sekundärträger (Sparren), l/500 bei rissgefährdeten Bauteilen, Kragarm 2·c/400.'),
      `${t('Beim Durchlaufträger gilt die Grenze je Feld mit seiner Spannweite l von Lager zu Lager (eine Einspannung zählt als Lager), am Kragarm mit der Kraglänge c. Die App rechnet die Biegelinie aus der Momentenlinie mit E · I des Profils, darum auch mit Kragarmen.')}${w ? ` ${tr`Massgebend: ${escapeHtml(t(w.what))}, w = ${f(w.w * 1000, 1)} mm bei w<sub>zul</sub> = ${downFixed(w.allowed * 1000, 1)} mm.`}` : ''}`,
      t('Einfeldträger mit Gleichlast: w = 5·q·l⁴/(384·E·I), Einzellast in der Mitte: w = F·l³/(48·E·I). Bei langen Trägern ist oft die Durchbiegung massgebend: I<sub>erf</sub> = 5·q·l⁴/(384·E·w<sub>zul</sub>).'),
    ]);
  }
  if (key === 'Grösste Spannweite') {
    return why(t('Wie rechnet man die Spannweite zurück?'), [
      t('Einfeldträger: V<sub>d</sub> = q<sub>d</sub>·l/2 und M<sub>d</sub> = q<sub>d</sub>·l²/8. Setzt man V<sub>d</sub> = V<sub>Rd</sub> und M<sub>d</sub> = M<sub>Rd</sub> und löst nach l auf, ist der kleinere Wert massgebend.'),
    ]);
  }
  if (key === 'Nachweis') {
    return proofIntro() + why(t('Wie liest man den Nachweis?'), [
      steel
        ? t('Jede Zeile ist ein Nachweis: Einwirkung geteilt durch Widerstand, bis 1.0 (100 %) erfüllt. Massgebend ist die grösste Ausnutzung η aus Biegung, Querkraft (bei Querschnittsklasse 4 auch der Zeile Querschnittsklasse) und Durchbiegung.')
        : t('Jede Zeile ist ein Nachweis: Einwirkung geteilt durch Widerstand, bis 1.0 (100 %) erfüllt. Massgebend ist die grösste Ausnutzung η aus Biegung, Schub, Querdruck und Durchbiegung.'),
      x.sls
        ? t('Die Durchbiegung zählt hier auch für die Wahl des Querschnitts („… auch nach Durchbiegung wählen“).')
        : t('Für die Wahl des Querschnitts zählt die Durchbiegung erst mit dem Haken „… auch nach Durchbiegung wählen“; im Nachweis steht sie immer.'),
      steel ? '' : t('Der Querdruck am Lager bestimmt den Querschnitt nicht: Er hat eine eigene Nachweiszeile. Reicht die Auflagerlänge nicht, muss der Balken länger aufliegen.'),
      ...app(x.list),
      t(NOT_CHECKED_BEAM),
    ]);
  }
  if (steel) {
    const W = x.wBar ? 'W̄<sub>y</sub>' : x.plastic === false ? `W<sub>el,${axis}</sub>` : `W<sub>pl,${axis}</sub>`;
    if (key === 'Erforderliches Widerstandsmoment') {
      if (x.wBar) {
        return why(t('Warum hier W̄<sub>y</sub>?'), [
          t(W_ERF),
          t('Querschnittsklasse 3: Die Flansche würden örtlich beulen, bevor der ganze Querschnitt fliesst – plastisch (W<sub>pl</sub>) ist nicht erlaubt. Elastisch begrenzt man bei Doppel-T-Profilen wie SIA 263 die Spannung in der Flanschmitte (in den Tabellen C5 die Spalte W̄<sub>y</sub>): W̄<sub>y</sub> = I<sub>y</sub> / ((h − t<sub>f</sub>)/2), etwas mehr als W<sub>el,y</sub> = I<sub>y</sub> / (h/2).'),
        ]);
      }
      return x.plastic === false
        ? why(t('Warum hier W<sub>el</sub>?'), [
          t(W_ERF),
          t('Elastisch heisst: Nur die äusserste Faser darf die Fliessgrenze erreichen. Das ist vorsichtiger als W<sub>pl</sub> und gilt für Querschnittsklasse 3 oder wenn die Aufgabe elastisch verlangt (Klasse 4 bräuchte W<sub>eff</sub>). Gewalzte I- und H-Profile rechnet man meist plastisch.'),
        ])
        : why(t('Warum W<sub>pl</sub>?'), [
          t(W_ERF),
          t('Gewalzte I- und H-Profile sind meist in Querschnittsklasse 1 oder 2: Der ganze Querschnitt darf fliessen, darum W<sub>pl</sub> (bei I- und H-Profilen um y rund 10–15 % mehr als W<sub>el</sub>, um z rund 50 % mehr).'),
        ]);
    }
    if (key.startsWith('Gewählt')) {
      return why(t('Wie wählt man das Profil?'), [
        tr`In der Profiltabelle das erste Profil der Reihe suchen, dessen ${W} ≥ W<sub>erf</sub> ist – es ist auch das leichteste. Die App rechnet die Querschnittswerte selbst aus den Profilmassen; wo die Marke „C5/18“ steht, kann man sie in SZS C5 vergleichen (für I- und H-Profile stehen dort auch M<sub>Rd</sub> und V<sub>Rd</sub> je Stahlsorte).`,
        t('Plastisch (W<sub>pl</sub>) darf man nur bei Querschnittsklasse 1 oder 2 rechnen. Klasse 3 (schlanke Flansche oder Wände, z. B. HEA 260–300 in S355) rechnet elastisch – Doppel-T-Profile um y wie SIA 263 mit W̄<sub>y</sub> in Flanschmitte (in C5 eine eigene Spalte), sonst mit W<sub>el</sub>. Klasse 4 beult vor dem Fliessen und braucht W<sub>eff</sub> – solche Profile wählt die App nicht.'),
        t('Achse y ist die starke Achse (Steg senkrecht, Biegung in der Ebene der Last), z die schwache: Um z hat ein I-Profil nur einen Bruchteil des Widerstands.'),
        ...app(x.pick),
      ]);
    }
    if (key === 'Querkraft') {
      return why(axis === 'z' ? t('Wer trägt die Querkraft um z?') : t('Wer trägt die Querkraft?'), [
        axis === 'z'
          ? t('Bei Biegung um z wirkt die Querkraft quer zum Steg: Dann tragen die Flansche (beim Hohlprofil die beiden waagrechten Wände). Die Schubfliessgrenze ist τ<sub>y</sub> = f<sub>y</sub>/√3.')
          : t('Die Schubspannungen fliessen fast ganz durch den Steg bzw. die senkrechten Wände. Bei I- und H-Profilen ist A<sub>v</sub> = A − 2·b·t<sub>f</sub> + (t<sub>w</sub> + 2r)·t<sub>f</sub>, etwas mehr als h·t<sub>w</sub>; beim Rechteck-Hohlprofil A<sub>v</sub> = A·h/(b + h), beim Rundrohr 2·A/π. Die Schubfliessgrenze ist τ<sub>y</sub> = f<sub>y</sub>/√3.'),
        t('Bei normalen Trägern ist der Schub selten massgebend – eher bei kurzen, hoch belasteten Trägern oder Einzellasten nahe am Lager.'),
      ]);
    }
    return '';
  }
  if (key === 'Festigkeiten') {
    return why(t('Woher kommen die Festigkeiten?'), [
      t('Bemessungswerte nach SIA 265: f<sub>d</sub> = f<sub>k</sub> / γ<sub>M</sub> mit den charakteristischen Werten nach EN 338 (Vollholz, γ<sub>M</sub> = 1.7) bzw. EN 14080 (Brettschichtholz, γ<sub>M</sub> = 1.5), wie im Skript auf 0.1 N/mm² gerundet; f<sub>v,d</sub> und f<sub>c,90,d</sub> sind Festwerte SIA 265. Die Holzbautabellen (HBT) zeigen dieselben Werte zum Nachschlagen.'),
      t('Bei Feuchte mit η<sub>w</sub> abmindern: 0.8 teilweise geschützt oder bewittert, 0.6 feucht.'),
      t('k<sub>h</sub> (Höheneffekt) setzt man im Normalfall nicht an, η<sub>t</sub> = 1.0.'),
    ]);
  }
  if (key === 'Erforderliche Höhe') {
    return why(t('Wie kommt man auf h?'), [
      t('Biegung: W = b·h²/6 ≥ M<sub>d</sub>/f<sub>m,d</sub>, also h<sub>M</sub> = √(6·M<sub>d</sub>/(f<sub>m,d</sub>·b)). Schub: τ = 1.5·V<sub>d</sub>/(b·h) ≤ f<sub>v,d</sub>, also h<sub>V</sub> = 1.5·V<sub>d</sub>/(f<sub>v,d</sub>·b).'),
      x.b > 0
        ? tr`Die Breite nimmt man an (hier b = ${f(x.b, 0)} mm) und rundet die Höhe auf ein Vielfaches von 40 mm (Brettschichtholz, Lamellen) bzw. 20 mm (Vollholz) auf.`
        : t('Die Breite nimmt man an (z. B. 120, 160, 200 mm) und rundet die Höhe auf ein Vielfaches von 40 mm (Brettschichtholz, Lamellen) bzw. 20 mm (Vollholz) auf.'),
      ...app(x.pick),
    ]);
  }
  if (key === 'Biegung') {
    return why(t('Warum zählt die Höhe so stark?'), [
      t('Beim Rechteck ist W = b · h² / 6 und I = b · h³ / 12: Die Höhe geht im Quadrat bzw. hoch drei ein, die Breite nur einfach. Darum stellt man Balken hochkant; liegt er flach (Biegung um z), sind b und h vertauscht.'),
      t('Das Eigengewicht eines Balkens ist g<sub>k</sub> = γ<sub>g</sub> · A mit der Raumlast γ<sub>g</sub> = 5 kN/m³ für Nadelholz und Brettschichtholz (Laubholz D30: 7.5 kN/m³).'),
    ]);
  }
  if (key === 'Schub') {
    return why(t('Warum der Faktor 1.5?'), [
      t('Im Rechteck ist die Schubspannung parabelförmig verteilt: in der Mitte 1.5-mal so gross wie V/A. V<sub>d</sub> nimmt man am Lager.'),
    ]);
  }
  if (key.startsWith('Querdruck')) {
    return why(t('Warum Querdruck?'), [
      t('Quer zur Faser ist Holz weich: Am Lager drückt die Lagerkraft auf die Fläche b·l<sub>A</sub>. Bei Holzbalken ist dieser Nachweis immer zu führen.'),
      t('Daraus die nötige Auflagerlänge l<sub>A</sub> = A<sub>d</sub>/(b·f<sub>c,90,d</sub>) – oder bei gegebener Auflagerlänge die Mindestbreite b<sub>min</sub> = A<sub>d</sub>/(l<sub>A</sub>·f<sub>c,90,d</sub>). Beim Durchlaufträger trägt das Innenlager meist am meisten.'),
    ]);
  }
  return '';
}

// ---------- Stütze ----------

// Bezeichnung der Profilform für „um die starke Achse y ein grosses i“
function shapeName(family) {
  const fam = String(family || '').toUpperCase();
  if (fam === 'IPE' || fam === 'IPEA') return t('Ein I-Profil');
  if (/^HE|^HL|^HD|^HP/.test(fam)) return t('Ein H-Profil');
  if (fam === 'UPE' || fam === 'UPN') return t('Ein U-Profil');
  if (fam === 'RRW' || fam === 'RRK') return t('Ein rechteckiges Hohlprofil');
  return t('Ein Profil');
}

// x: { timber, r (column-check.js steelColumn bzw. timberColumn), name, family (Stahl), k (columnLengths), material
// ({ lambda0, glulam }, Holz), table (Tabellenzeile k_c zur Erklärung), gamma (Lastbeiwert von Hand), list (Absätze der App
// zum Schritt „Nachweis“) }. Den Schritt „Stütze auf Lager …“ und die Last aus Flächenlasten erklärt die App selbst.
// Ohne r (kein Profil reicht) gibt es nur die Boxen zu Last und Knicklänge.
export function columnWhy(title, x) {
  if (!x) return '';
  const key = plainTitle(title);
  const k = x.k;
  if (key === 'Bemessungslast') {
    const gamma = x.gamma || 1;
    return why(t('Woher kommt N<sub>d</sub>?'), [
      Math.abs(gamma - 1) > 1e-9
        ? tr`N ist hier von Hand eingegeben und charakteristisch; der Lastbeiwert γ<sub>F</sub> = ${f(gamma, 2)} macht daraus den Bemessungswert N<sub>d</sub> = γ<sub>F</sub> · N.`
        : t('N<sub>d</sub> ist hier von Hand eingegeben und schon ein Bemessungswert (γ<sub>F</sub> = 1).'),
      x.timber
        ? t('Die Sicherheit des Holzes steckt in f<sub>c,0,d</sub> = f<sub>c,0,k</sub> / γ<sub>M</sub>, nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.')
        : t('Der Widerstandsbeiwert γ<sub>M1</sub> = 1.05 steht nur auf der Widerstandsseite (in N<sub>K,Rd</sub>), nicht noch einmal bei der Last. Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.'),
    ]);
  }
  if (key === 'Knicklänge' && k) {
    return why(t('Was ist die Knicklänge?'), [
      t('L<sub>K</sub> ist die Länge, auf der die Stütze wie ein beidseitig gelenkiger Stab ausknickt (eine halbe Sinuswelle). Je fester die Enden gehalten sind, desto kürzer: Fall 1 (eingespannt – frei) 2 · L, Fall 2 (gelenkig – gelenkig) 1 · L, Fall 3 (eingespannt – gelenkig) 0.7 · L, Fall 4 (beidseitig eingespannt) 0.5 · L.'),
      k.zOwn
        ? tr`Hier ${k.yText} – L<sub>K,y</sub> = ${f(k.LkY, 2)} m; um z ${k.zText} – L<sub>K,z</sub> = ${f(k.LkZ, 2)} m. Im Zweifel nimmt man Fall 2 (β = 1).`
        : tr`Hier ${k.yText} – L<sub>K</sub> = ${f(k.LkY, 2)} m. Im Zweifel nimmt man Fall 2 (β = 1).`,
      t('<i>Typische Fehler:</i> L statt L<sub>K</sub> einsetzen; übersehen, dass die Stütze um y und z verschieden gehalten sein kann (z. B. ein Riegel in halber Höhe nur in einer Richtung).'),
    ]);
  }
  const r = x.r;
  if (!r) return '';
  const gov = r.governing;
  const sameAxes = Math.abs(r.y.nRd - r.z.nRd) < 1e-9;
  if (x.timber) {
    const round = r.section && r.section.shape === 'round';
    if (key.startsWith('Querschnittswerte')) {
      return round
        ? why(t('Warum i = d/4?'), [t('Für den Kreis ist i = √(I/A) = d/4, in allen Richtungen gleich. Rundholz knickt darum in die Richtung mit der grösseren Knicklänge.')])
        : why(t('Warum i = 0.289 · b?'), [t('Für ein Rechteck ist i = √(I/A) = h/√12 = 0.289·h um y und 0.289·b um z. Massgebend ist meist die kleinere Seite b.')]);
    }
    if (key === 'Schlankheit') {
      const lk = Math.max(r.y.Lk, r.z.Lk) * 1000;
      return why(t('Was ist λ<sub>rel</sub>?'), [
        round
          ? tr`λ = L<sub>K</sub> / i, beide in mm. Grenze λ ≤ 150 (Windverbände 200), daraus d<sub>min</sub> = 4 · L<sub>K</sub> / 150 = ${upFixed((4 * lk) / 150, 0)} mm.`
          : tr`λ = L<sub>K</sub> / i, beide in mm. Grenze λ ≤ 150 (Windverbände 200), daraus b<sub>min</sub> = L<sub>K,z</sub> / (0.289 · 150) = ${upFixed((r.z.Lk * 1000) / (0.289 * 150), 0)} mm.`,
        x.material && x.material.lambda0 < (x.material.glulam ? 60 : 57)
          ? tr`λ<sub>rel</sub> = λ/π · √(f<sub>c,0,k</sub>/E<sub>0,05</sub>) vergleicht mit der Euler-Knickspannung. Vereinfacht, wie an der Bauschule üblich: λ/57 für Vollholz, λ/60 für Brettschichtholz – aber nie mehr als der genaue Wert. Für diese Holzart ist er kleiner: λ<sub>0</sub> = ${x.material.lambda0}.`
          : x.material
          ? tr`λ<sub>rel</sub> = λ/π · √(f<sub>c,0,k</sub>/E<sub>0,05</sub>) vergleicht mit der Euler-Knickspannung. Vereinfacht, wie an der Bauschule üblich: λ/57 für Vollholz, λ/60 für Brettschichtholz (hier λ<sub>0</sub> = ${x.material.lambda0}).`
          : t('λ<sub>rel</sub> = λ/π · √(f<sub>c,0,k</sub>/E<sub>0,05</sub>) vergleicht mit der Euler-Knickspannung. Vereinfacht, wie an der Bauschule üblich: λ/57 für Vollholz, λ/60 für Brettschichtholz.'),
      ]);
    }
    if (key.startsWith('Knickbeiwert')) {
      return x.table
        ? why(t('Wie liest man k<sub>c</sub> ab?'), [
          t('Tabelle HBT S. 52: Zeilen λ<sub>rel</sub> in Schritten von 0.02, Spalten Vollholz und Brettschichtholz. λ<sub>rel</sub> auf zwei Stellen runden; liegt der Wert dann zwischen zwei Zeilen (ungerade Hundertstel), nimmt man die nächsthöhere.'),
          t('Brettschichtholz ist gerader und gleichmässiger als Vollholz: β<sub>c</sub> = 0.1 statt 0.2, darum ein etwas höheres k<sub>c</sub>. Die App rechnet k<sub>c</sub> genau nach SIA 265 und zeigt die Tabellenzeile nur zur Erklärung; die Seitenangabe zeigt, wo man nachschlagen kann.'),
        ])
        : why(t('Woher kommt k<sub>c</sub>?'), [
          t('Hier exakt nach SIA 265 gerechnet: k = 0.5·[1 + β<sub>c</sub>(λ<sub>rel</sub> − 0.3) + λ<sub>rel</sub>²], dann k<sub>c</sub> = 1 / (k + √(k² − λ<sub>rel</sub>²)). Bis λ<sub>rel</sub> = 0.3 ist k<sub>c</sub> = 1.'),
          t('Die Tabelle HBT S. 52 gibt dieselben Werte in Schritten von 0.02 an; mit „k<sub>c</sub>-Tabellenzeile (HBT) zeigen“ steht die Tabellenzeile zur Erklärung im Lösungsweg, gerechnet wird genau.'),
        ]);
    }
    if (key.startsWith('Knickwiderstand')) {
      return why(t('Was steckt im Nachweis?'), [
        t('σ<sub>c,0,d</sub> = N<sub>d</sub>/A ≤ k<sub>c</sub>·f<sub>c,0,d</sub>·η<sub>w</sub>, umgestellt N<sub>K,Rd</sub> = k<sub>c</sub>·f<sub>c,0,d</sub>·η<sub>w</sub>·A.'),
        t('η<sub>w</sub>: Feuchteklasse 1 (vor Witterung geschützt) 1.0, Feuchteklasse 2 (teilweise geschützt oder bewittert) 0.8, Feuchteklasse 3 (direkt bewittert oder feucht) 0.6.'),
        t('Gesuchte Höhe bei gegebener Breite: h<sub>erf</sub> = N<sub>d</sub> / (k<sub>c</sub>·f<sub>c,0,d</sub>·η<sub>w</sub>·b). k<sub>c</sub> hängt nur von b ab, solange um z geknickt wird.'),
        t('<i>Typische Fehler:</i> i um die falsche Achse (h statt b), η<sub>w</sub> vergessen, k<sub>c</sub> nicht auf die nächste Zeile aufgerundet.'),
      ]);
    }
  } else {
    if (key.startsWith('Querschnittswerte')) {
      const sameI = Math.abs(r.y.i - r.z.i) < 1e-9;
      return why(t('Warum der Trägheitsradius i?'), [
        `${t('Ob ein Stab knickt, hängt davon ab, wie weit sein Material von der Achse entfernt liegt: i = √(I/A).')} ${sameI ? t('Beim quadratischen Hohlprofil und beim Rundrohr ist i um beide Achsen gleich.') : `${tr`${shapeName(x.family)} hat um die starke Achse y ein grosses i, um die schwache Achse z ein kleines – bei gleicher Knicklänge knickt es um z zuerst.`}${gov.axis === 'y' && !sameAxes ? ` ${t('Hier ist die Stütze um z kürzer gehalten (L<sub>K,z</sub> &lt; L<sub>K,y</sub>), darum ist Knicken um y massgebend.')}` : ''}`}`,
        tr`${escapeHtml(x.name || '')}: i<sub>y</sub> = ${f(r.y.i, 2)} cm, i<sub>z</sub> = ${f(r.z.i, 2)} cm. A, I und i rechnet die App aus den Abmessungen; zum Vergleich stehen sie in den Profiltabellen (SZS C5).`,
        r.cls === 4 ? t('Querschnittsklasse 4: Die dünnen Bleche beulen örtlich aus, bevor der Querschnitt fliesst. Darum zählt nur die wirksame Fläche A<sub>eff</sub> (EN 1993-1-5): in der Schlankheit λ̄<sub>K</sub> und im Knickwiderstand.') : '',
      ]);
    }
    if (key === 'Schlankheit') {
      return why(t('Was sagt die Schlankheit?'), [
        tr`λ<sub>K</sub> = L<sub>K</sub> / i, beide in cm. λ<sub>E</sub> = π·√(E/f<sub>y</sub>) ist die Schlankheit, bei der die Euler-Knickspannung gerade f<sub>y</sub> erreicht: ${f(r.y.lambdaE, 1)} für f<sub>y</sub> = ${r.fy} N/mm².`,
        tr`λ̄<sub>K</sub> = λ<sub>K</sub>/λ<sub>E</sub>: unter 0.2 knickt nichts (χ = 1), um 1 sind Knicken und Fliessen gleich wichtig, darüber dominiert das Knicken. Hier λ̄<sub>K,${gov.axis}</sub> = ${f(gov.lambdaBar, 3)}; die ideale Euler-Knicklast ist N<sub>cr,${gov.axis}</sub> = ${f(gov.ncr, 0)} kN.`,
        t('<i>Typischer Fehler:</i> L<sub>K</sub> in m und i in cm gemischt – λ wird 100-mal zu klein. Grenzen: λ<sub>K</sub> ≤ 200 für Haupttragelemente, 250 für Verbände.'),
      ]);
    }
    if (key.startsWith('Knickspannungskurve')) {
      return why(t('Warum diese Knickspannungskurve?'), [
        t('Echte Stützen sind nie ganz gerade und haben Eigenspannungen aus dem Walzen oder Schweissen. Die Kurven a bis d fassen das zusammen; ein grösseres α<sub>K</sub> bedeutet mehr Abminderung (a 0.21, b 0.34, c 0.49, d 0.76).'),
        t('Zuordnung nach SIA 263 Figur 7: hohe Walzprofile ((h − t<sub>f</sub>)/b &gt; 1.2, z. B. IPE, HEA/HEB/HEM ab 400) um y → a, um z → b; gedrungene H-Profile ((h − t<sub>f</sub>)/b ≤ 1.2, HEA/HEB/HEM bis 360) um y → b, um z → c; t<sub>f</sub> &gt; 100 mm → d. Warmgefertigte Hohlprofile RRW → a. Kaltgefertigte RRK, U-Profile und die Rundrohre ROR (im Katalog „nahtlos und geschweisst“, nicht sicher warmgefertigt) → c.'),
        t('χ<sub>K</sub> ist der Anteil der plastischen Normalkraft, der wegen des Knickens noch übrig bleibt; im Lösungsweg auf drei Stellen gezeigt, gerechnet mit dem genauen Wert. Statt mit der Formel kann man χ<sub>K</sub> auch aus einer Tabelle der Abminderungsfaktoren über λ̄<sub>K</sub> ablesen – sie folgt derselben Formel.'),
      ]);
    }
    if (key.startsWith('Knickwiderstand')) {
      return why(t('Wie liest man das Ergebnis?'), [
        sameAxes ? t('Beide Achsen ergeben denselben Widerstand.') : tr`Massgebend ist die Achse mit dem kleineren N<sub>K,Rd</sub>, hier ${gov.axis}.`,
        t('Für die Vorbemessung liest man N<sub>K,Rd</sub> in den Bemessungstafeln SZS C4 ab (über L<sub>K</sub>, γ<sub>M1</sub> = 1.05 ist schon drin); die Seitenangabe an der Zeile sagt, wo. Die App rechnet selbst: bis auf die Rundung gleich; bei Querschnittsklasse 4 rechnen die Tafeln feiner und liegen bis 5 % höher, die App bleibt mit A<sub>eff</sub> bei f<sub>y</sub> auf der sicheren Seite.'),
        t('Reicht es nicht: grösseres Profil oder eine kürzere Knicklänge (anderer Eulerfall, die Stütze um z zusätzlich halten). Eine höhere Stahlsorte bringt bei schlanken Stützen wenig, weil E gleich bleibt.'),
      ]);
    }
  }
  if (key === 'Nachweis') {
    return proofIntro() + why(t('Wie liest man den Nachweis?'), [
      t('Jede Zeile ist ein Nachweis: Einwirkung geteilt durch Widerstand, bis 1.0 (100 %) erfüllt. Fürs Knicken N<sub>d</sub> / N<sub>K,Rd</sub>.'),
      ...app(x.list),
      t('Nicht nachgewiesen sind Knicken mit Biegung (Interaktion), die Anschlüsse und das Fundament.'),
    ]);
  }
  return '';
}

// ---------- Zugstab ----------

// x: { timber, list (Absätze nur dieser App zum Schritt „Nachweis“) }. Den Schritt mit der Last (Stab aus der Skizze
// bzw. auf dem Lager) erklärt die App selbst.
export function tensionWhy(title, x) {
  if (!x) return '';
  const key = plainTitle(title);
  if (key === 'Erforderliche Querschnittsfläche') {
    return x.timber
      ? why(t('Wie kommt man auf A?'), [
        t('Aus N<sub>d</sub> ≤ N<sub>t,Rd</sub> = f<sub>t,0,d</sub> · A folgt A<sub>erf</sub> = N<sub>d</sub> / f<sub>t,0,d</sub>. Einheiten: N<sub>d</sub> in N (kN × 1000), f<sub>t,0,d</sub> in N/mm², dann kommt A in mm² heraus.'),
        t('Dann einen Querschnitt wählen, dessen Fläche mindestens A<sub>erf</sub> ist. Weil der Anschluss den Querschnitt schwächt, wählt man beim Holz eher grosszügig.'),
      ])
      : why(t('Wie bemisst man einen Zugstab?'), [
        t('Unter Zug darf der ganze Querschnitt fliessen: N<sub>t,Rd</sub> = A · f<sub>y</sub> / γ<sub>M1</sub>. Umgestellt nach A: A<sub>erf</sub> = N<sub>d</sub> · γ<sub>M1</sub> / f<sub>y</sub>.'),
        t('Dann in der Profiltabelle das leichteste Profil suchen, dessen Fläche A mindestens A<sub>erf</sub> ist. Für Hänger und Zuganker nimmt man oft Rundstahl, Flachstahl oder Hohlprofile.'),
        t('<i>Einheiten:</i> N<sub>d</sub> in kN, f<sub>y</sub> in kN/cm² (235 N/mm² = 23.5 kN/cm²), dann kommt A in cm² heraus.'),
      ]);
  }
  if (key.startsWith('Gewählt')) {
    return why(t('Was ist mit dem Anschluss?'), [
      t('Die Rechnung gilt für den vollen Querschnitt. Am Anschluss fehlt oft Material: Löcher für Schrauben verkleinern die Fläche auf A<sub>net</sub>.'),
      t('Dort prüft man den Bruch: N<sub>u,Rd</sub> = 0.9 · A<sub>net</sub> · f<sub>u</sub> / γ<sub>M2</sub> mit der Zugfestigkeit f<sub>u</sub> (S235: 360 N/mm²) und γ<sub>M2</sub> = 1.25. Massgebend ist der kleinere Wert.'),
    ]);
  }
  if (key === 'Zugfestigkeit') {
    return why(t('Warum ist Zug beim Holz heikel?'), [
      t('Längs zur Faser trägt Holz Zug gut, aber es bricht spröde – ohne Vorwarnung. Äste und schräg laufende Fasern schwächen es, darum ist f<sub>t,0,d</sub> beim Vollholz kleiner als die Druckfestigkeit.'),
      t('Bei Feuchte wird mit η<sub>w</sub> abgemindert, wie bei den übrigen Festigkeiten.'),
    ]);
  }
  if (key === 'Zugwiderstand') {
    return why(t('Was heisst Nettoquerschnitt?'), [
      t('Am Anschluss bohrt man Löcher für Bolzen und Stabdübel oder schneidet Schlitze für Bleche. Dort bleibt weniger Holz übrig: der Nettoquerschnitt.'),
      t('Weil Holz auf Zug spröde ist, entscheidet sich ein hölzerner Zugstab fast immer am Anschluss. Die Bemessung hier mit dem vollen Querschnitt ist die erste Kontrolle; der Anschluss braucht einen eigenen Nachweis.'),
    ]);
  }
  if (key === 'Nachweis') {
    return proofIntro() + why(t('Wie liest man den Nachweis?'), [
      t('N<sub>d</sub> / N<sub>t,Rd</sub>: bis 1.0 (100 %) ist der Nachweis erfüllt. Ein gezogener Stab knickt nicht – darum gibt es keine Knicklänge und keine Abminderung wie χ<sub>K</sub> oder k<sub>c</sub>.'),
      ...app(x.list),
      t('Nicht nachgewiesen sind der Anschluss (Nettoquerschnitt, Verbindungsmittel) und Zug mit Biegung.'),
    ]);
  }
  return '';
}
