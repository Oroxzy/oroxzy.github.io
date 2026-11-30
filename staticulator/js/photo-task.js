// Foto-Import (Dialog: shared/photo-import.js): Antwort des Foto-Workers in ein System von StatiCulator übertragen.
// Ohne Seite und ohne Netz, damit die Tests es prüfen (js/tests-ui.js). Auftrag und Antwortformat stehen im
// Worker (worker/src/prompt.js, SYSTEM_PROMPT und TASK_SCHEMA): Achse, zwei Lager, Lasten wie im System der App.
// Gegenstück in BeamSmith Web: js/photo-task.js (Auftrag „beamsmith“, Durchlaufträger).
import { t } from '../shared/i18n.js';

// Auftrag an den Worker
export const PHOTO_APP = 'staticulator';

// Ist die Antwort eine Trägeraufgabe? (Achse aus mindestens zwei Punkten)
export function isPhotoTask(task) {
  return !!task && typeof task === 'object' && Array.isArray(task.axis) && task.axis.length >= 2;
}

// { model, lost }: model geht an sanitizeModel (js/app.js). Das Antwortformat enthält nur, was StatiCulator
// darstellen kann; was nicht geht (Einspannungen, mehr Lager …), nennt die KI selbst in "hinweise".
export function photoTaskModel(task) {
  return {
    model: {
      title: typeof task.title === 'string' && task.title.trim() ? task.title.trim() : t('Aufgabe aus Foto'),
      axis: task.axis,
      supports: task.supports,
      loads: task.loads,
      pivot: 'B',
    },
    lost: [],
  };
}
