// Tests zu keys.js; läuft in tests-core.js mit
import { KEYS, HINTS, keyRow, deedOf, ownsKeys } from './keys.js';
import { Chess } from '../vendor/chess.js/chess.js';
import { germanSan } from './judge.js';

export function keysTests(check) {
  const deed = (key) => deedOf(key)?.deed || '';
  const firsts = ['e4', 'Sf3', 'sf3', 'Lb5', 'Txd1', 'Dh5', 'Kf1', '0-0', 'O-O', 'Springer nach f3', 'Bauer e4', 'Rochade', 'kurze Rochade', 'lange Rochade', 'exd5'];
  check('Tasten: Womit ein Zug beginnt, das geht ins Eingabefeld', firsts.filter((text) => deed(text[0]) !== 'type'), []);
  check('Tasten: kein Zug der Grundstellung beginnt mit einer Taste für einen Knopf', new Chess().moves().map(germanSan).filter((san) => deed(san[0]) !== 'type'), []);
  check('Tasten: Knöpfe, auch mit Umschalttaste', [' ', 'w', 'W', 'm', 'u', 'i', 'I', 'n', 'P', '?'].map(deed), ['main', 'say', 'say', 'sound', 'flip', 'relations', 'relations', 'new', 'dance', 'help']);
  check('Tasten: Ziffern zählen die Knöpfe', ['1', '2', '3', '9'].map((key) => deedOf(key).index), [0, 1, 2, 8]);
  check('Tasten: alles andere tut nichts', ['Enter', 'Tab', 'Shift', 'F5', 'ArrowLeft', 'Escape', 'x', 'y', '+', 'Dead', 'Backspace', 'Home'].map(deed).filter(Boolean), []);
  check('Tasten: In der Übersicht steht jede Taste, die etwas tut', ['w', 'm', 'u', 'i', 'n', 'p', 'v', '?', '1', '2', '3'].filter((key) => !KEYS.some(({ keys }) => keys.includes(key.toUpperCase()))), []);
  check('Tasten: Das Wichtigste steht zuoberst', KEYS.map(({ top }) => Boolean(top)), [true, true, true, false, false, false, false, false, false, false, false, false, false]);
  check('Tasten: Zeile mit Getipptem und goldenem Knopf', [keyRow(KEYS[0]), keyRow(KEYS[1])], ['<div><dt><samp>e4</samp><i>oder</i><samp>Sf3</samp><i>dann</i><kbd>Enter</kbd></dt><dd>Zug lostippen, Enter zieht</dd></div>', '<div><dt><kbd class="wide">Leertaste</kbd></dt><dd>drückt den <b class="keys-gold">goldenen Knopf</b></dd></div>']);
  check('Tasten: Am Knopf steht eine Taste, die es gibt', Object.values(HINTS).filter((key) => !KEYS.some(({ keys }) => keys.includes(key))), []);
  const at = (field) => ownsKeys({ closest: () => field });
  check('Tasten: im leeren Eingabefeld gelten sie, sonst gehören sie dem Feld', [at(null), at({ id: 'typeInput', value: '' }), at({ id: 'typeInput', value: 'e' }), at({ type: 'checkbox' }), at({ id: 'levelSelect', value: '' }), at({ id: 'typeInput', value: ' ' })], [false, false, true, false, true, false]);
}
