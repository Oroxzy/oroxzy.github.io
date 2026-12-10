// Rechen-Worker: rechnet die Wand mit dem übersetzten Rechenkern (engine.js) im Hintergrund, damit die Seite beim
// Rechnen bedienbar bleibt. Eine laufende Rechnung lässt sich nicht unterbrechen (sie ist synchron); die Seite beendet
// den Worker dann und startet einen neuen (R-P4-INT-002).
//
// Nachricht an den Worker: { id, data, freePlan }  (data = engine/api.js buildRequest-Format)
// Antwort: { id, ms, result, plan, freePlan?, error? }
//   plan     = Plan des Ergebnisses als einfache Daten { pieces, layouts } (Quelle der Einrast-Kanten)
//   freePlan = nur auf Wunsch und nur bei ungültigem Ergebnis: Plan derselben Wände ohne Öffnungen (Ersatzquelle,
//              R-P4-SNA-005, höchstens 3 s); fehlt der Schlüssel, gab es nichts zu rechnen
import { calculateWithPlan, DEFAULT_DEADLINE_US } from './api.js?v=202612101720';

const OPENING = ['öffnung', 'oeffnung', 'offnung', 'opening'];
const isBad = (r) => r.Items.some((it) => ['fehler', 'konflikt'].includes(String(it[1]).trim().toLowerCase()));

self.onmessage = (event) => {
  const { id, data, freePlan } = event.data;
  const t0 = performance.now();
  try {
    const main = calculateWithPlan(data, { deadlineUs: DEFAULT_DEADLINE_US });
    const answer = { id, result: main.result, plan: main.plan, cancelled: main.cancelled, cancelReason: main.cancelReason };
    // Ersatzquelle nur, wenn das Ergebnis selbst kein gültiger Plan ist (die App fragt sie nur an, wenn sie fehlt)
    if (freePlan && (isBad(main.result) || main.cancelled)) {
      const walls = { ...data, Geometry: data.Geometry.filter((g) => !OPENING.includes(String(g.Kind).trim().toLowerCase())) };
      try {
        const free = calculateWithPlan(walls, { deadlineUs: 3000000 });
        answer.freePlan = isBad(free.result) || free.cancelled ? null : free.plan;
      } catch {
        answer.freePlan = null;
      }
    }
    answer.ms = performance.now() - t0;
    self.postMessage(answer);
  } catch (error) {
    self.postMessage({ id, error: `${error && error.name ? error.name : 'Error'}: ${error && error.message ? error.message : error}`, ms: performance.now() - t0 });
  }
};
