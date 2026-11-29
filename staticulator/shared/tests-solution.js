// Tests zum Lösungsweg der Statik und zu „Eigene Lösung prüfen“, gleich in beiden Apps: Jede App ruft sie mit ihren
// eigenen Funktionen auf (solve, internalForces, renderSolution aus js/statik.js und js/solution.js, judgeValue aus
// js/self-check.js). Fälle aus der Prüfrunde vom 29.11.2026 (Stichproben mit unabhängiger Handrechnung).

// TeX-Quelltexte eines Lösungswegs (ohne KaTeX, z. B. in Node: <code>…</code>; im Browser die Annotationen)
function texSources(html) {
  const out = [...String(html).matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1]);
  const notes = [...String(html).matchAll(/<annotation encoding="application\/x-tex">([^<]*)<\/annotation>/g)].map((m) => m[1]);
  return [...out, ...notes].join(' ').replace(/&amp;/g, '&');
}

const straight = (L) => [{ x: 0, z: 0 }, { x: L, z: 0 }];
const twoSupports = (xa, xb) => [{ name: 'A', type: 'fest', x: xa }, { name: 'B', type: 'rolle', x: xb }];

export function solutionChecks({ solve, internalForces, renderSolution, judgeValue }) {
  const checks = [];
  const near = (a, b, tol = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= tol;

  // 1. Länge und Wert einer Streckenlast im Produkt nicht gerundet (1 Dezimale: 1.75 m bleibt 1.75, nicht 1.8)
  const tri = {
    axis: straight(6.5), supports: twoSupports(0, 6.5), pivot: 'B',
    loads: [{ kind: 'q', dir: 'down', value: 0, value2: 20, x1: 4, x2: 5.75 }, { kind: 'F', dir: 'down', value: 15, x: 3.25 }],
  };
  let result = solve(tri);
  let tex = result.ok ? texSources(renderSolution(result, internalForces(result), 1, {})) : '';
  checks.push({ ok: tex.includes('\\tfrac{1}{2} \\cdot 20.0 \\cdot 1.75') && !tex.includes('\\cdot 1.8)'), text: 'Dreieckslast über 1.75 m bei einer Dezimale: im Produkt ½ · 20.0 · 1.75 (nicht 1.8)' });
  const small = {
    axis: straight(9), supports: twoSupports(1.5, 7), pivot: 'A',
    loads: [{ kind: 'q', dir: 'down', value: 0.42, x1: 0, x2: 9 }, { kind: 'F', dir: 'down', value: 12, x: 0 }],
  };
  result = solve(small);
  tex = result.ok ? texSources(renderSolution(result, internalForces(result), 1, {})) : '';
  checks.push({ ok: tex.includes('0.42 \\cdot 9.0') && !tex.includes('0.4 \\cdot 9.0'), text: 'Streckenlast 0.42 kN/m bei einer Dezimale: im Produkt 0.42 · 9.0 (nicht 0.4)' });

  // 1b. Gezeigte, gerundete Zahlen gehen nicht auf: „≈“ statt „=“ (36.38 − 20.03 = 16.35, genau 16.34)
  const approx = {
    axis: straight(6.5), supports: twoSupports(0, 6.5), pivot: 'B',
    loads: [{ kind: 'q', dir: 'down', value: 3.75, x1: 0, x2: 6.5 }, { kind: 'F', dir: 'down', value: 12, x: 2.25 }],
  };
  result = solve(approx);
  tex = result.ok ? texSources(renderSolution(result, internalForces(result), 2, {})) : '';
  checks.push({ ok: tex.includes('36.38 - 20.03 \\approx 16.34') && !tex.includes('20.03 = 16.34'), text: 'Σ V mit gerundeten Zahlen: B_z = 36.38 − 20.03 ≈ 16.34 (nicht „= 16.34“)' });

  // 2. Kein „V = 0“ am freien Ende, wenn eine Last dort endet (Rundungsrauschen von V)
  for (const [L, xb, q, F, xF] of [[6, 4, 3, 25, 1.5], [9.5, 4.5, 12.5, 25, 1.5]]) {
    const model = { axis: straight(L), supports: twoSupports(0, xb), pivot: 'B', loads: [{ kind: 'q', dir: 'down', value: q, x1: 0, x2: L }, { kind: 'F', dir: 'down', value: F, x: xF }] };
    result = solve(model);
    const forces = result.ok ? internalForces(result) : null;
    const zeros = forces && forces.ok ? forces.zeroCrossings.map((z) => z.x) : [];
    checks.push({ ok: zeros.length === 2 && zeros.every((x) => x < L - 1e-6), text: `Kragarm mit Gleichlast bis zum Ende (L = ${L} m, B bei ${xb} m): V wechselt nur bei ${zeros.map((x) => x.toFixed(2)).join(' und ')} m das Vorzeichen, nicht am freien Ende` });
  }

  // 3. Trapezlast mit Vorzeichenwechsel 6 → −6 auf 6 m: zwei Dreiecke, A = 6 kN ↑, B = 6 kN ↓, M = ±2·√3 kNm
  const flip = { axis: straight(6), supports: twoSupports(0, 6), pivot: 'B', loads: [{ kind: 'q', dir: 'down', value: 6, value2: -6, x1: 0, x2: 6 }] };
  result = solve(flip);
  const byName = result.ok ? Object.fromEntries(result.reactions.map((r) => [r.name, r.Rz])) : {};
  const forces = result.ok ? internalForces(result) : null;
  checks.push({
    ok: near(byName.A, 6) && near(byName.B, -6) && forces && forces.ok && near(forces.mMax.m, 2 * Math.sqrt(3), 1e-6) && near(forces.mMin.m, -2 * Math.sqrt(3), 1e-6),
    text: `q 6 → −6 auf zwei Lagern: A_z = ${Number(byName.A).toFixed(2)}, B_z = ${Number(byName.B).toFixed(2)} kN, M = ${forces && forces.ok ? `${forces.mMax.m.toFixed(3)} / ${forces.mMin.m.toFixed(3)}` : '–'} kNm (soll 6.00, −6.00, ±3.464)`,
  });

  // geteilte Last: eine Klammer „q1 (Teil 1, Dreieck)“, nicht „q1 (Teil 1) (Dreieck)“
  const flipHtml = result.ok ? renderSolution(result, forces, 2, {}) : '';
  checks.push({ ok: flipHtml.includes('(Teil 1, Dreieck)') && !flipHtml.includes('(Teil 1) ('), text: 'q 6 → −6: Glieder heissen „q1 (Teil 1, Dreieck)“ (eine Klammer)' });

  // Durchlaufträger mit unbelastetem Kragarm (nur BeamSmith; StatiCulator rechnet nur zwei Lager)
  const cont = { axis: straight(10), supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 4 }, { name: 'C', type: 'rolle', x: 8 }], pivot: 'B', loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 8 }] };
  const contResult = solve(cont);
  if (contResult.ok) {
    const contTex = texSources(renderSolution(contResult, internalForces(contResult), 2, {}));
    checks.push({ ok: contTex.includes('(\\text{Kragarm ohne Last})') && !/M_\{C\} = 0 = /.test(contTex), text: 'Kragarm ohne Last: „M_C = 0 kNm (Kragarm ohne Last)“ statt „M_C = 0 = 0.00“' });
    checks.push({ ok: /A_\{z\} = V_\{1,A\} = -?[\d.]+\\,\\text\{kN\}/.test(contTex), text: 'Endlager mit nur einem Anteil: „A_z = V_1,A = … kN“ ohne doppelte Zahl' });
  }

  // Gleich in beiden Apps: Vorzeichenwechsel genau über einem Lager heisst „bei Lager B“ (Abstand ab dem Lager links)
  const over = { axis: straight(8), supports: twoSupports(0, 6), pivot: 'B', loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 8 }] };
  const overResult = solve(over);
  const overHtml = overResult.ok ? renderSolution(overResult, internalForces(overResult), 2, {}) : '';
  checks.push({ ok: overHtml.includes('(bei Lager B)') && !overHtml.includes('6.00 m rechts von A'), text: 'Feld mit Kragarm: „V wechselt das Vorzeichen bei x = 6.00 m (bei Lager B)“ in beiden Apps' });

  // 4. Träger ohne Länge (Länge 0 getippt): keine Lösung, sondern ein Fehler (früher in StatiCulator die alte Lösung)
  const noLength = { axis: straight(0), supports: twoSupports(2, 8.5), pivot: 'B', loads: [{ kind: 'F', dir: 'down', value: 10, x: 4 }] };
  result = solve(noLength);
  checks.push({ ok: result && result.ok === false && !!result.error, text: `Träger mit Länge 0: Fehler statt Lösung („${result && result.error}“)` });

  // 5. „Eigene Lösung prüfen“: Vorzeichen vor den Toleranzen, Toleranzen an die Dezimalstellen gebunden
  const cases = [
    [-0.02, 0.02, 'flip', 'B_z = 0.02 ↑ als −0.02 eingetragen: Richtung falsch'],
    [0.14, 0.10, 'off', 'A_z = 0.10 als 0.14 eingetragen: daneben, nicht „fast“'],
    [0.11, 0.10, 'good', 'A_z = 0.10 als 0.11: stimmt (eine Einheit der letzten Stelle)'],
    [0.12, 0.10, 'near', 'A_z = 0.10 als 0.12: fast (Rundung)'],
    [-38.33, 38.33, 'flip', 'A_z = 38.33 als −38.33: Richtung falsch'],
    [38.5, 38.33, 'good', 'A_z = 38.33 als 38.5: stimmt (0.5 %)'],
    [39.0, 38.33, 'near', 'A_z = 38.33 als 39.0: fast (2 %)'],
    [40.0, 38.33, 'off', 'A_z = 38.33 als 40.0: daneben'],
    [-0.001, 0.001, 'good', 'Wert 0.00 (0.001) als −0.001: stimmt (Vorzeichen eines gerundeten Nullwerts zählt nicht)'],
  ];
  for (const [entered, value, want, text] of cases) {
    const got = judgeValue(entered, value, 2).state;
    checks.push({ ok: got === want, text: `${text} (${got})` });
  }
  return checks;
}
