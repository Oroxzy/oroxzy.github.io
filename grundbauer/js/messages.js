// Meldungen von Grundbauer Web, zweisprachig. Die Rechenmodule liefern nur { code, params }; der Text entsteht
// hier bzw. in den Bereichsdateien messages-<bereich>.js (je ein Agent, damit niemand dieselbe Datei ändert).
// Jede Bereichsdatei exportiert MESSAGES = { code: (params) => L('…', '…') }. tests-messages.js prüft, dass jeder
// Code in beiden Sprachen einen Text hat und dass Codes nicht doppelt vorkommen.
import { L } from './i18n.js';
import { MESSAGES as EARTH } from './messages-earth.js';
import { MESSAGES as SHEET } from './messages-sheet.js';
import { MESSAGES as WALL } from './messages-wall.js';

const fmt = (value) => String(value).replace('-', '−');

// Eingabeprüfung (model.inputIssues)
export const MODEL_MESSAGES = {
  valueRange: (p) => L(`Wert ausserhalb ${fmt(p.min)} … ${fmt(p.max)} ${p.unit ?? ''}`.trim(), `Value outside ${fmt(p.min)} … ${fmt(p.max)} ${p.unit ?? ''}`.trim()),
  noActiveLayer: () => L('Noch keine Bodenschicht auf der aktiven Seite.', 'No soil layer on the active side yet.'),
};

export const AREAS = { model: MODEL_MESSAGES, earth: EARTH, sheet: SHEET, wall: WALL };
export const MESSAGES = Object.assign({}, MODEL_MESSAGES, EARTH, SHEET, WALL);

// Text zu { code, params }; unbekannte Codes bleiben sichtbar statt zu verschwinden
export function message(item) {
  if (!item) return '';
  const fn = MESSAGES[item.code];
  return fn ? fn(item.params || {}) : item.code;
}
