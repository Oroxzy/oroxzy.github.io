// Einrasten beim Ziehen einer Schenkellänge (ohne DOM, in Node testbar) – «Fangen» wie im CAD:
//   bündig  Das Stabende kommt auf die Achse oder eine Aussenkante eines anderen, schon festen Schenkels zu liegen
//           (z. B. das Ende eines senkrechten Schenkels bündig mit der Unterkante des waagrechten Stabs), oder auf
//           die Höhe einer Ecke bzw. eines Endes eines festen Schenkels.
//   gleich  Der Schenkel wird gleich lang wie ein paralleler Schenkel (z. B. die zwei Seiten eines U).
// Fest sind die Schenkel vor dem gezogenen: Sie bewegen sich nicht, wenn sich dessen Länge ändert (die Skizze hängt am
// Anfang des ersten Schenkels). Steuert ein Vorlagen-Parameter auch einen früheren Schenkel, gibt es kein bündiges
// Einrasten (der Anfang würde mitwandern).
// g: Geometrie beim Anfassen (sketch.js geometry, mm, mit legs[].start/end/dir), alles in derselben Lage wie die Skizze.

const dot = (a, b) => a.x * b.x + a.y * b.y;

// Ergebnis: { L, guide } – L in mm (auf ganze cm gerundet), guide = { kind, from, to } in mm oder null
export function snapLength(g, i, L0, Lraw, k, { tolPx = 7, ds = g.ds || 10, sameParam = () => false, earlierMoves = false } = {}) {
  const legs = g.legs;
  const leg = legs[i];
  if (!leg || !(k > 0)) return { L: Lraw, guide: null };
  const tol = tolPx / k;
  const dir = leg.dir;
  const tEnd0 = dot({ x: leg.end.x - leg.start.x, y: leg.end.y - leg.start.y }, dir);
  const endAt = (L) => ({ x: leg.end.x + dir.x * (L - L0), y: leg.end.y + dir.y * (L - L0) });
  const cands = [];
  if (!earlierMoves) {
    for (let j = 0; j < i; j++) {
      const o = legs[j];
      const perp = Math.abs(dot(o.dir, dir)) < 0.02;
      // Achse und – bei Schenkeln quer dazu – beide Aussenkanten
      const offsets = perp ? [0, ds / 2, -ds / 2] : [];
      for (const off of offsets) {
        const p = { x: o.start.x + dir.x * off, y: o.start.y + dir.y * off };
        const t = dot({ x: p.x - leg.start.x, y: p.y - leg.start.y }, dir);
        cands.push({ L: L0 + (t - tEnd0), kind: off ? 'kante' : 'achse', ref: p, along: o.dir });
      }
      // Ecken und Enden fester Schenkel (nicht der direkte Vorgänger – dessen Ende ist unser Anfang)
      if (j < i - 1) {
        for (const p of [o.start, o.end]) {
          const t = dot({ x: p.x - leg.start.x, y: p.y - leg.start.y }, dir);
          cands.push({ L: L0 + (t - tEnd0), kind: 'ecke', ref: p, along: null });
        }
      }
    }
  }
  legs.forEach((o, j) => {
    if (j === i || sameParam(j)) return;
    if (Math.abs(dot(o.dir, dir)) > 0.999) cands.push({ L: o.L, kind: 'gleich', ref: o.end, along: null, leg: j });
  });
  let best = null;
  for (const c of cands) {
    if (!(c.L >= 10)) continue;
    const d = Math.abs(c.L - Lraw);
    if (d <= tol && (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && c.kind === 'gleich'))) best = { ...c, d };
  }
  if (!best) return { L: Lraw, guide: null };
  const L = Math.max(10, Math.round(best.L / 10) * 10);
  const end = endAt(best.L);
  let guide;
  if (best.kind === 'gleich') {
    // Hinweis über dem gleich langen Schenkel, auf seiner eigenen Achse: nach einem Haken (Biegung über 90°) liegt
    // sein Anfangs-Eckpunkt auf der Linie des vorherigen Schenkels – ohne Lotung liefe der Balken schräg durch die Form
    const o = legs[best.leg];
    const onAxis = (p) => { const t = (p.x - o.a.x) * o.dir.x + (p.y - o.a.y) * o.dir.y; return { x: o.a.x + o.dir.x * t, y: o.a.y + o.dir.y * t }; };
    guide = { kind: 'gleich', from: onAxis(o.start), to: onAxis(o.end), end, leg: best.leg };
  } else {
    // Hilfslinie vom Bezugspunkt quer zur Zugrichtung bis zum Stabende
    guide = { kind: best.kind, from: best.ref, to: end };
  }
  return { L, guide };
}
