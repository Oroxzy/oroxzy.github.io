// Ziehen in der Skizze von Eisenlister Web: Griffe ↔ (Länge) und ↻ (Winkel) mit Pointer Events.
// Die Rechnung steckt in sketch.js (lengthFromDrag, angleFromDrag), hier nur Zeiger, Fokus und Ablauf.
// Während des Ziehens bleibt der Massstab stehen (sonst «springt» die Skizze bei jeder Änderung).
import { toMm, toPx, lengthFromDrag, angleFromDrag, angleDragOffset, nearestChoice } from './sketch.js';
import { snapLength } from './snap.js';
import { templateById, toSchenkel, legParam, bendParam, carryRolls } from './shapes.js';
import { cleanLegs } from './rebar-core.js';
import { LIMITS } from './model.js';

// Neue Form nach dem Ziehen: Vorlage bleibt, wenn der gezogene Wert ein Parameter ist, sonst freie Form
export function applyLegLength(form, i, L) {
  const tpl = templateById(form.vorlage);
  const key = legParam(tpl, i);
  if (tpl && key) {
    const params = { ...form.params, [key]: L };
    return { vorlage: tpl.id, params, schenkel: carryRolls(toSchenkel(tpl, params), form.schenkel) };
  }
  const schenkel = cleanLegs(form.schenkel).map((s, k) => (k === i ? { ...s, L } : { ...s }));
  return { vorlage: null, params: null, schenkel };
}

export function applyBendAngle(form, i, A) {
  const tpl = templateById(form.vorlage);
  const bp = bendParam(tpl, i);
  if (tpl && bp) {
    const def = tpl.params.find((p) => p.key === bp.key);
    let value = bp.sign * A;
    if (def && def.choices) value = nearestChoice(Math.abs(value), def.choices) * Math.sign(value || 1);
    if (def && def.choices && value < 0) value = Math.abs(value); // Hakenwinkel nur positiv
    const params = { ...form.params, [bp.key]: value };
    return { vorlage: tpl.id, params, schenkel: carryRolls(toSchenkel(tpl, params), form.schenkel) };
  }
  const schenkel = cleanLegs(form.schenkel).map((s, k) => (k === i ? { ...s, A } : { ...s }));
  return { vorlage: null, params: null, schenkel };
}

// box: Element mit der SVG-Skizze. api: { getDraft(), getView(), getGeometry(), preview(form, view, info), commit(), cancel(form) }
// info = { kind: 'len' | 'ang', index, value } beschreibt den gezogenen Griff (Länge in mm bzw. Winkel in Grad) – für die
// Hervorhebung und die Anzeige des Werts in der Skizze (editorSvg: opts.active). Freiwillig:
// api.dragStart(info) gleich beim Anfassen (noch ohne Änderung der Form).
// Winkel: Beim Anfassen wird der Versatz zwischen Zeiger und heutigem Winkel gemerkt – der Griff muss nicht genau
// auf der Richtung des folgenden Schenkels liegen (nach Haken sitzt er neben dem Bogen), der Winkel springt nicht.
const DEAD_PX = 4; // Totzone in Bildschirmpixeln

export function initSketchDrag(box, api) {
  let drag = null;
  // Doppelklick auf einen Längengriff selbst erkennen: Der Browser meldet dblclick wegen der Zeigererfassung an der
  // Skizze (nicht am Griff), und zwischen den Klicks wird die Skizze neu gezeichnet. Zwei kurze Klicks ohne Ziehen
  // auf denselben Griff innert 450 ms = Doppelklick (geht auch als Doppeltippen auf dem Handy).
  let lastTap = null;

  const localPx = (event) => {
    const svg = box.querySelector('svg');
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    return { x: (event.clientX - rect.left) * (vb.width / rect.width), y: (event.clientY - rect.top) * (vb.height / rect.height) };
  };

  box.addEventListener('pointerdown', (event) => {
    // Fokus-Falle vermeiden: ein Feld ausserhalb der Skizze verliert den Fokus (sonst gingen Strg+Z und die
    // Pfeiltasten nach dem Klick in die Skizze noch ins letzte Feld)
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function' && !box.contains(active)) active.blur();
    box.focus({ preventScroll: true });
    const handle = event.target.closest('[data-drag]');
    if (!handle || event.button > 0) return;
    if (drag) return; // zweiter Finger auf einem anderen Griff: der laufende Zug bleibt
    const view = api.getView();
    const g = api.getGeometry();
    if (!view || !g) return;
    event.preventDefault();
    try {
      box.setPointerCapture(event.pointerId);
    } catch {
      // Zeiger ohne Erfassung (z. B. künstliche Ereignisse): Ziehen geht trotzdem, solange er über der Skizze bleibt
    }
    const kind = handle.dataset.drag;
    const index = Number(kind === 'len' ? handle.dataset.leg : handle.dataset.bend);
    if (kind === 'len' && typeof api.minLeg === 'function' && lastTap && lastTap.index === index && !lastTap.moved
      && event.timeStamp - lastTap.t < 450 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 10) {
      lastTap = null;
      try { box.releasePointerCapture(event.pointerId); } catch { /* nicht erfasst */ }
      api.minLeg(index);
      return;
    }
    lastTap = kind === 'len' ? { index, t: event.timeStamp, x: event.clientX, y: event.clientY, moved: false } : null;
    const draft = api.getDraft();
    drag = {
      kind, index, view, g,
      form: JSON.parse(JSON.stringify(draft.form)),
      legs: cleanLegs(draft.form.schenkel),
      p0: toMm(view, localPx(event)),
      c0: { x: event.clientX, y: event.clientY },
      live: false, // erst nach DEAD_PX Bewegung ändert sich etwas (Zittern beim Anklicken, Doppeltippen)
      pointerId: event.pointerId,
      offset: 0,
    };
    if (kind === 'ang') drag.offset = angleDragOffset(g.legs[index].end, g.legs[index].dir, drag.p0, drag.legs[index].A);
    box.classList.add('dragging');
    handle.classList.add('active');
    if (typeof api.dragStart === 'function') api.dragStart({ kind, index, value: kind === 'len' ? drag.legs[index].L : drag.legs[index].A });
  });

  // Ein Griff nimmt den Finger ganz (kein Scrollen der Seite); daneben scrollt die Seite auf dem Handy weiter
  // (CSS touch-action: pan-y an der Skizze). preventDefault hier auch für Browser, die touch-action an SVG-Teilen
  // nicht beachten.
  box.addEventListener('touchstart', (event) => {
    if (event.target && event.target.closest && event.target.closest('[data-drag]')) event.preventDefault();
  }, { passive: false });

  // Zeigerbewegungen kommen oft schneller als die Bildwiederholung: nur die letzte je Bild rechnen und zeichnen
  box.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.live) {
      if (Math.hypot(event.clientX - drag.c0.x, event.clientY - drag.c0.y) < DEAD_PX) return;
      drag.live = true;
      if (lastTap) lastTap.moved = true;
    }
    drag.pending = { clientX: event.clientX, clientY: event.clientY, shiftKey: event.shiftKey, altKey: event.altKey };
    if (!drag.raf) {
      drag.raf = requestAnimationFrame(() => {
        if (!drag) return;
        drag.raf = 0;
        flushMove();
      });
    }
  });

  const flushMove = () => {
    const event = drag && drag.pending;
    if (!event) return;
    drag.pending = null;
    const p = toMm(drag.view, localPx(event));
    let form;
    let value;
    let guide = null;
    if (drag.kind === 'len') {
      const leg = drag.g.legs[drag.index];
      let L = lengthFromDrag(drag.legs[drag.index].L, leg.dir, drag.p0, p, { step: event.shiftKey ? 50 : 10, max: LIMITS.laenge });
      // Einrasten an Kanten, Ecken und gleich langen Parallelen (nicht mit Umschalt- oder Alt-Taste)
      if (!event.altKey && !event.shiftKey) {
        const tpl = templateById(drag.form.vorlage);
        const key = legParam(tpl, drag.index);
        const snap = snapLength(drag.g, drag.index, drag.legs[drag.index].L, L, drag.view.k, {
          ds: drag.g.ds,
          sameParam: (j) => Boolean(tpl && key && legParam(tpl, j) === key),
          earlierMoves: Boolean(tpl && key && tpl.legs.slice(0, drag.index).some((l) => l.L === key)),
        });
        L = Math.min(snap.L, Math.max(LIMITS.laenge, drag.legs[drag.index].L)); // höchstens 20 m wie die Felder
        guide = snap.guide;
      }
      form = applyLegLength(drag.form, drag.index, L);
      value = L;
    } else {
      const leg = drag.g.legs[drag.index];
      const last = drag.lastA ?? drag.legs[drag.index].A;
      let A = angleFromDrag(leg.end, leg.dir, p, { step: event.altKey ? 1 : 15, offset: drag.offset, from: last });
      if (A === 0) A = last >= 0 ? (event.altKey ? 1 : 15) : -(event.altKey ? 1 : 15);
      drag.lastA = A;
      form = applyBendAngle(drag.form, drag.index, A);
      value = A;
    }
    api.preview(form, drag.view, { kind: drag.kind, index: drag.index, value });
    drawGuide(guide);
  };

  // Hilfslinie des Einrastens über die frisch gezeichnete Skizze legen (bleibt nur bis zum nächsten Zeichnen)
  const drawGuide = (guide) => {
    const svg = box.querySelector('svg');
    if (!svg || !guide || !drag) return;
    const P = (q) => toPx(drag.view, q);
    const r = (v) => Math.round(v * 10) / 10;
    let html;
    if (guide.kind === 'gleich') {
      const a = P(guide.from);
      const b = P(guide.to);
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      html = `<line x1="${r(a.x)}" y1="${r(a.y)}" x2="${r(b.x)}" y2="${r(b.y)}" stroke="#0ea5e9" stroke-opacity="0.35" stroke-width="14" stroke-linecap="round"/>`
        + `<circle cx="${r(m.x)}" cy="${r(m.y)}" r="10" fill="#0ea5e9"/><text x="${r(m.x)}" y="${r(m.y)}" dy="0.36em" text-anchor="middle" font-size="14" font-weight="700" fill="#ffffff">=</text>`;
    } else {
      const a = P(guide.from);
      const b = P(guide.to);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      const s = { x: a.x - u.x * 14, y: a.y - u.y * 14 };
      const e2 = { x: b.x + u.x * 14, y: b.y + u.y * 14 };
      html = `<line x1="${r(s.x)}" y1="${r(s.y)}" x2="${r(e2.x)}" y2="${r(e2.y)}" stroke="#0ea5e9" stroke-width="1.6" stroke-dasharray="5 4"/>`
        + `<circle cx="${r(a.x)}" cy="${r(a.y)}" r="3.5" fill="#0ea5e9"/><circle cx="${r(b.x)}" cy="${r(b.y)}" r="3.5" fill="#0ea5e9"/>`;
    }
    svg.insertAdjacentHTML('beforeend', `<g class="snap-guide" pointer-events="none">${html}</g>`);
  };

  const end = (event, cancelled = false) => {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    try {
      box.releasePointerCapture(drag.pointerId);
    } catch {
      // schon losgelassen
    }
    // noch nicht gezeichnete letzte Bewegung: beim Loslassen übernehmen, beim Abbrechen verwerfen
    if (drag.raf) { cancelAnimationFrame(drag.raf); drag.raf = 0; }
    if (!cancelled) flushMove();
    box.classList.remove('dragging');
    const tap = !cancelled && !drag.live ? { kind: drag.kind, index: drag.index } : null;
    if (cancelled) api.cancel(drag.form);
    else api.commit();
    drag = null;
    // Klick ohne Ziehen auf einen Winkelgriff: Biegung wählen (z. B. ihre Biegerolle)
    if (tap && tap.kind === 'ang' && typeof api.bendClick === 'function') api.bendClick(tap.index);
  };
  box.addEventListener('pointerup', (event) => end(event));
  box.addEventListener('pointercancel', (event) => end(event, true));
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) end(null, true);
  });
}
