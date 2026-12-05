// Lager und Lasten nur auf dem Träger (gleich in StatiCulator Web und BeamSmith Web): Positionen werden auf die
// Trägerachse von xmin bis xmax begrenzt, statt eine Fehlermeldung „liegt ausserhalb“ zu zeigen.
//   Lager, Einzellasten       auf das nächste Trägerende
//   Streckenlast, teils draussen   am Trägerende abgeschnitten; eine Trapezlast behält ihre Neigung
//                                  (der Wert am neuen Ende wird interpoliert)
//   Streckenlast, ganz draussen    rückt mit ihrer Länge ans nächste Trägerende
//   Streckenlast mit Länge 0       bleibt stehen, wenn sie auf dem Träger liegt (die App meldet „hat keine Länge“)
// base: Stand vor der Änderung (beim Ziehen des Trägerendes, beim Tippen der Länge). Daraus kommen Länge und
// Werte einer Streckenlast, damit sie wieder vollständig ist, wenn der Träger zurück auf die alte Länge geht.
const EPS = 1e-9;

const roundMm = (value) => Math.round(value * 1000) / 1000;
const roundValue = (value) => Math.round(value * 1e4) / 1e4;
const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

// Liefert die Liste der verschobenen Elemente: [{ kind: 'support' | 'load', index }]
export function fitToSpan(model, xmin, xmax, base = null) {
  const moved = [];
  if (!isNum(xmin) || !isNum(xmax) || xmax - xmin < 1e-6) return moved;
  const within = (x) => Math.min(xmax, Math.max(xmin, x));
  model.supports.forEach((support, index) => {
    if (!isNum(support.x)) return;
    const x = within(support.x);
    if (Math.abs(x - support.x) > EPS) {
      support.x = roundMm(x);
      moved.push({ kind: 'support', index });
    }
  });
  model.loads.forEach((load, index) => {
    if (load.kind !== 'q') {
      if (!isNum(load.x)) return;
      const x = within(load.x);
      if (Math.abs(x - load.x) > EPS) {
        load.x = roundMm(x);
        moved.push({ kind: 'load', index });
      }
      return;
    }
    if (!isNum(load.x1) || !isNum(load.x2)) return;
    const original = base && base.loads[index] && base.loads[index].kind === 'q' ? base.loads[index] : load;
    // a = linkes, b = rechtes Ende mit ihren Werten (ohne value2 gleichmässig)
    const flipped = load.x1 > load.x2;
    const a = { x: flipped ? load.x2 : load.x1, v: flipped && isNum(load.value2) ? load.value2 : load.value };
    const b = { x: flipped ? load.x1 : load.x2, v: isNum(load.value2) ? (flipped ? load.value : load.value2) : null };
    const uniform = b.v === null;
    const valueAt = (x) => (uniform || Math.abs(b.x - a.x) < EPS ? a.v : a.v + ((b.v - a.v) * (x - a.x)) / (b.x - a.x));
    // Länge 0 (z. B. „bis“ = „von“ getippt): bleibt stehen, solange sie auf dem Träger liegt – die App meldet
    // „hat keine Länge“. Nicht als „ausserhalb“ ans Trägerende schieben, dorthin hat sie niemand gesetzt.
    const zero = b.x - a.x < 1e-6;
    const outside = zero ? a.x > xmax + EPS || b.x < xmin - EPS : a.x >= xmax - 1e-6 || b.x <= xmin + 1e-6;
    if (outside) {
      // ganz draussen: mit der ursprünglichen Länge ans nächste Ende
      const length = Math.min(xmax - xmin, Math.abs(original.x2 - original.x1) || (b.x - a.x));
      const right = (original.x1 + original.x2) / 2 >= (xmin + xmax) / 2;
      const x1 = roundMm(right ? Math.max(xmin, xmax - length) : xmin);
      const x2 = roundMm(right ? xmax : Math.min(xmax, xmin + length));
      if (length < 1e-6) return;
      // Werte gehören zu ihren Enden: war die Last umgekehrt eingegeben (x1 > x2), tauschen. Vor dem
      // Überschreiben bestimmen – ohne base ist original dieselbe Last.
      const v1 = original.value;
      const v2 = original.value2;
      const reversed = original.x1 > original.x2 && isNum(v2);
      load.x1 = x1;
      load.x2 = x2;
      load.value = reversed ? v2 : v1;
      if (isNum(v2)) load.value2 = reversed ? v1 : v2;
      else delete load.value2;
      moved.push({ kind: 'load', index });
      return;
    }
    if (a.x >= xmin - EPS && b.x <= xmax + EPS) return;
    const x1 = Math.max(a.x, xmin);
    const x2 = Math.min(b.x, xmax);
    const v1 = valueAt(x1);
    const v2 = valueAt(x2);
    load.x1 = roundMm(x1);
    load.x2 = roundMm(x2);
    if (!uniform) {
      load.value = roundValue(v1);
      load.value2 = roundValue(v2);
    }
    moved.push({ kind: 'load', index });
  });
  return moved;
}

// Lager und Lasten aus base übernehmen (Lage und Werte), z. B. bei jedem Schritt beim Ziehen des Trägerendes,
// damit fitToSpan immer vom Stand vor der Änderung ausgeht. keep(kind, index, end): Ende nicht zurücksetzen
// (wandert mit dem gezogenen Knoten mit); end ist 'x', 'x1', 'x2' oder 'z' (Höhe von Lager bzw. Last).
export function restoreFrom(model, base, keep = () => false) {
  model.supports.forEach((support, index) => {
    const b = base.supports[index];
    if (!b) return;
    if (!keep('support', index, 'x')) support.x = b.x;
    if ('z' in b && !keep('support', index, 'z')) support.z = b.z;
  });
  model.loads.forEach((load, index) => {
    const b = base.loads[index];
    if (!b || b.kind !== load.kind) return;
    if (load.kind === 'q') {
      if (!keep('load', index, 'x1')) load.x1 = b.x1;
      if (!keep('load', index, 'x2')) load.x2 = b.x2;
      load.value = b.value;
      if ('value2' in b) load.value2 = b.value2;
      else delete load.value2;
    } else {
      if (!keep('load', index, 'x')) load.x = b.x;
      if ('z' in b && !keep('load', index, 'z')) load.z = b.z;
    }
  });
}
