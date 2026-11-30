// Foto-Import (Dialog: shared/photo-import.js): Antwort des Foto-Workers in ein System von BeamSmith übertragen.
// Ohne Seite und ohne Netz, damit die Tests es prüfen (js/tests-ui.js). Auftrag und Antwortformat stehen im
// Worker (Repo StatiCulator, worker/src/prompt.js, BEAMSMITH_PROMPT und BEAMSMITH_SCHEMA): gerader Träger ab x = 0
// mit der Länge "length", beliebig viele Lager (auch Einspannung), senkrechte Einzel- und Streckenlasten. Steht
// ein Lager auf einer Stütze (Spriess, Joch …) oder hängt es an einem Hänger, liefert die KI deren Länge als "z"
// (negativ unten, positiv oben): das wird die Lagerhöhe, also „Stütze aus der Skizze“. Was BeamSmith nicht
// darstellen kann (Horizontallasten, abgestufte Achse …), nennt die KI in "nicht_uebertragen"; die App zeigt es
// als eigenen Abschnitt im Hinweis „Aus Foto übernommen“.
import { staticulatorLosses } from './file-check.js';
import { t } from '../shared/i18n.js';

// Auftrag an den Worker
export const PHOTO_APP = 'beamsmith';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
const texts = (value) => (Array.isArray(value) ? value.filter((text) => typeof text === 'string' && text.trim()).map((text) => text.trim()) : []);
const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

// Ist die Antwort eine Trägeraufgabe? Format von BeamSmith (Länge) oder – solange der Worker den Auftrag
// „beamsmith“ noch nicht kennt – das von StatiCulator (Achse aus mindestens zwei Punkten)
export function isPhotoTask(task) {
  if (!task || typeof task !== 'object') return false;
  if (isNum(task.length)) return task.length > 0;
  return Array.isArray(task.axis) && task.axis.length >= 2;
}

// { model, lost }: model geht an sanitizeModel (js/app.js), lost sind die Teile der Aufgabe, die BeamSmith nicht
// darstellen kann (kurze Texte für den Hinweis). limits: Höchstzahl der Lager und Lasten wie in app.js.
export function photoTaskModel(task, limits = {}) {
  const title = typeof task.title === 'string' && task.title.trim() ? task.title.trim() : t('Aufgabe aus Foto');
  const lost = texts(task.nicht_uebertragen);
  if (!isNum(task.length)) {
    // Antwort im Format von StatiCulator (Achse, Lager mit Höhe, Horizontallasten): wie eine Datei aus
    // StatiCulator Web öffnen und sagen, was wegfällt
    lost.push(...staticulatorLosses(task, limits));
    return { model: { title, axis: task.axis, supports: list(task.supports), loads: list(task.loads) }, lost };
  }
  const L = task.length;
  // Lager von links nach rechts: die Namen A, B, C … folgen der Reihenfolge (wie „Lager sortieren“). z: Länge
  // der Stütze (negativ) bzw. des Hängers (positiv) relativ zur Achse auf z = 0; eine Einspannung bleibt auf der
  // Achse (sanitizeModel in app.js), ältere Worker liefern kein z
  const supports = list(task.supports)
    .map((s) => ({ type: s.type, x: isNum(s.x) ? s.x : null, z: s.type !== 'einspannung' && isNum(s.z) && s.z !== 0 ? s.z : null }))
    .sort((a, b) => (a.x === null ? 1 : b.x === null ? -1 : a.x - b.x));
  const loads = list(task.loads).map((l) => (l.kind === 'q'
    ? { kind: 'q', dir: l.dir, value: l.value, value2: isNum(l.value2) ? l.value2 : null, x1: l.x1, x2: l.x2, name: l.name }
    : { kind: 'F', dir: l.dir, value: l.value, x: l.x, z: null, name: l.name }));
  const model = { title, length: L, axis: [{ x: 0, z: 0 }, { x: L, z: 0 }], supports, loads };
  // Horizontallasten und zu viele Lager oder Lasten fallen beim Übernehmen weg (sanitizeModel): auch das nennen
  lost.push(...staticulatorLosses(model, limits));
  return { model, lost };
}
