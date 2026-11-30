// Kurzes Aufblitzen, gleich in BeamSmith Web und StatiCulator Web: zeigt, wo sich durch eine Aktion an anderer Stelle
// etwas geändert hat – Lager oder Last in der Skizze gezogen oder mit den Pfeiltasten verschoben (Zeile der Tabelle),
// in der Tabelle geändert oder neu (Element in der Skizze), Rückgängig/Wiederholen (beides), „Profil übernehmen“
// (Felder der Karte „Träger“), Auflagerkraft übernommen (Feld N).
// Aussehen in shared/app.css (.flash: neongrüne Umrandung blitzt zweimal auf; nur mit Bewegung zusätzlich ein Hüpfer).

const DURATION = 1600; // ms, wie die Animation in app.css

const asList = (targets) => {
  if (!targets) return [];
  if (typeof targets.length === 'number' && typeof targets !== 'string') return [...targets].flat().filter(Boolean);
  return [targets];
};

// Elemente kurz aufblitzen lassen. scroll: das erste ins Bild holen, wenn es nicht sichtbar ist (z. B. die Karte
// „Träger“ nach „Profil übernehmen“ weiter unten auf der Seite)
export function flash(targets, { scroll = false } = {}) {
  if (typeof document === 'undefined') return;
  const list = asList(targets).filter((el) => el && el.classList);
  for (const el of list) {
    el.classList.remove('flash');
    void el.offsetWidth; // Animation neu starten, auch wenn sie noch läuft
    el.classList.add('flash');
    clearTimeout(el.flashTimer);
    el.flashTimer = setTimeout(() => el.classList.remove('flash'), DURATION + 100);
  }
  if (scroll && list.length) reveal(list[0]);
}

// Elemente der Skizze aufblitzen lassen (Tabelle → Skizze). root: Behälter der Skizze (#figure); refs wie die Zeilen
// der Tabellen und data-ref der Skizze, z. B. ['S:1', 'L:0', 'P:1']. Beschriftungen (.lbl) blitzen mit.
export function flashFigure(root, refs) {
  const svg = root && root.querySelector && root.querySelector('svg');
  if (!svg || !refs || !refs.length) return;
  flash(refs.flatMap((ref) => [...svg.querySelectorAll(`[data-ref="${ref}"]`)]));
}

// ins Bild holen, nur wenn nötig; die Kopfzeile oben ist fest, darum mittig
function reveal(el) {
  const rect = el.getBoundingClientRect();
  const height = window.innerHeight || document.documentElement.clientHeight;
  const top = (document.querySelector('.topbar') || { getBoundingClientRect: () => ({ bottom: 0 }) }).getBoundingClientRect().bottom;
  if (rect.top >= Math.max(0, top) && rect.bottom <= height) return;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Was hat sich gegenüber before (Kopie des Modells vor der Aktion) geändert? Liefert je Liste (axis, supports, loads)
// die geänderten oder neuen Einträge als Objekte des aktuellen Modells – Lager können danach umsortiert werden, darum
// keine Nummern – und beim Träger (beam) die geänderten Felder.
export function changedItems(before, model) {
  const out = { axis: [], supports: [], loads: [], beam: [] };
  if (!before || !model) return out;
  for (const key of ['axis', 'supports', 'loads']) {
    const old = Array.isArray(before[key]) ? before[key] : [];
    const now = Array.isArray(model[key]) ? model[key] : [];
    // gleicher Inhalt an anderer Stelle (Lager umsortiert) zählt nicht als Änderung
    const rest = old.map((item) => JSON.stringify(item));
    for (const item of now) {
      const at = rest.indexOf(JSON.stringify(item));
      if (at >= 0) rest.splice(at, 1);
      else out[key].push(item);
    }
  }
  const b0 = before.beam || {};
  const b1 = model.beam || {};
  out.beam = Object.keys({ ...b0, ...b1 }).filter((key) => !same(b0[key], b1[key]));
  return out;
}
