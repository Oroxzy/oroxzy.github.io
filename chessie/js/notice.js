// Info-Fenster im Brett: Partieende (resultOf, showResult) und kurze Einblendung zu besonderen Zügen (eventOf,
// showEvent). Jedes nennt das Fachwort und erklärt es in einem Satz. resultOf, eventOf und countGrades sind rein
// (ohne DOM) und in tests-core.js geprüft.
import { SIDE } from './judge.js';
import { CHECK, eventWords, eventNames, resultWords, resultPhrase, FRIEND, closingText } from './phrases.js';
import { THEMES } from './notebook.js';
import { UNIT, SHEET, ANIM, unitRow } from './units.js';
import { isEnglish, t, tr } from './lang.js';

const EVENT_MS = 3600;
const LATE_MS = 450;          // so lange nehmen die Knöpfe nichts an, wenn sie sich doch einmal verschieben mussten (setNote)
const other = (color) => (color === 'w' ? 'b' : 'w');

// Ende der Partie oder null. mode 'play': color ist die Farbe des Spielers.
// kind: win | lose | mate (Analyse) | draw; say: was die Stimme dazu sagt
// rival: Die Partie läuft gegen ein Gegenüber (über einen Link), nicht gegen Stockfish
export function resultOf(chess, { mode, color, rival = false }) {
  if (!chess.isGameOver()) return null;
  const turn = chess.turn();
  if (chess.isCheckmate()) {
    const key = mode !== 'play' ? 'mate' : turn === color ? 'lose' : 'win';
    const title = { mate: t('Schachmatt'), lose: t('Niederlage'), win: t('Sieg!') }[key];
    const words = key === 'lose' && rival ? 'beaten' : key;
    return { kind: key, title, word: key === 'mate' ? tr`${SIDE[other(turn)]} gewinnt` : t('Schachmatt'), text: resultWords[words](turn), king: turn, say: resultPhrase(words, turn) };
  }
  const draw = (word, key) => ({ kind: 'draw', title: t('Remis'), word, text: resultWords[key](turn), king: turn, say: resultPhrase(key, turn) });
  if (chess.isStalemate()) return draw(t('Unentschieden: Patt'), 'stalemate');
  if (chess.isInsufficientMaterial()) return draw(t('Unentschieden: zu wenig Material'), 'material');
  if (chess.isThreefoldRepetition()) return draw(t('Unentschieden: Stellungswiederholung'), 'repetition');
  return draw(t('Unentschieden: 50-Züge-Regel'), 'fifty');
}

// Aufgegeben (Partie gegen ein Gegenüber): loser hat aufgegeben, color ist die eigene Farbe. Aufbau wie resultOf
export function resignResult(loser, color) {
  const mine = loser === color;
  const text = mine ? FRIEND.gaveUp : FRIEND.theyGaveUp;
  return { kind: mine ? 'lose' : 'win', title: mine ? t('Aufgegeben') : t('Sieg!'), word: isEnglish() ? 'Resignation' : 'Aufgabe', text, king: loser, say: text };
}

// Besonderer Zug oder Schach, sonst null. move: Zug von chess.js, chess: Stellung danach.
// name: Baustein, den die Stimme immer sagt; more: die Erklärung dazu (nur die ersten Male); alone: more ersetzt name;
// check: zugleich Schach
export function eventOf(move, chess, { mode, color }) {
  if (chess.isGameOver()) return null;
  const turn = chess.turn(), check = chess.inCheck();
  const event = (title, name, more) => ({ title, text: more + (check && name !== CHECK ? ` ${tr`Und: ${CHECK}`}` : ''), name, more, check });
  const who = mode !== 'play' || move.color === color ? 'du' : 'er';
  for (const [flag, title] of [['k', t('Kurze Rochade')], ['q', t('Lange Rochade')]]) if (move.flags.includes(flag)) return event(title, eventNames[flag], eventWords.castle[who]);
  if (move.flags.includes('e')) return event('En passant', eventNames.e, eventWords.passing[who]);
  if (move.promotion) return { ...event(t('Umwandlung'), eventNames.promotion(move.promotion), eventWords.promotion[who](move.promotion)), alone: who === 'du' };
  if (!check) return null;
  return event(CHECK, CHECK, mode !== 'play' ? eventWords.check(turn) : turn === color ? eventWords.ownKing : eventWords.theirKing);
}

// eigene Züge zählen: grades ist nach Zugnummer (0, 1, …) abgelegt, own(index): eigener Zug? „Ungenau“ und eine verpasste
// Chance sind keine Fehler, stehen aber da (loose): Sonst liest man nach einer Niederlage „Fehler 0, Patzer 0“ und versteht sie nicht
export function countGrades(grades, total, own) {
  const count = { moves: 0, good: 0, loose: 0, mistakes: 0, blunders: 0 };
  for (let index = 0; index < total; index++) {
    if (!own(index)) continue;
    const grade = grades[index]?.grade;
    count.moves++;
    if (['good', 'best', 'found'].includes(grade)) count.good++;
    if (['inaccuracy', 'missed'].includes(grade)) count.loose++;
    if (grade === 'mistake') count.mistakes++;
    if (grade === 'blunder') count.blunders++;
  }
  return count;
}

// Der Gedanke am Schluss in Worten: { kind: 'again' | 'praise', text, lesson (nur bei „again“) } oder null. thought: closing() aus notebook.js
export const closingNote = (thought) => thought && { kind: thought.kind, text: closingText(thought), ...(thought.kind === 'again' && { lesson: THEMES[thought.theme].lesson }) };

function add(parent, name, className, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

// Reihe tanzender Figuren für das Fenster: main in der Mitte, die übrigen Arten links und rechts
export const danceRow = (main) => { const others = ['p', 'n', 'b', 'r', 'q', 'k'].filter((type) => type !== main); return [...others.slice(0, 3), main, ...others.slice(3, 5)]; };

// Fenster zum Partieende. box: <div hidden> über dem Brett; image: Bild des Königs; dancers: Bilder von Figuren, die
// statt des Königs tanzen (ohne Bewegung stehen sie still); weepers: { sheet: Blatt der Pixel-Figuren, color, types }
// – Figuren, die statt des Königs weinen (Niederlage; ohne Bewegung lassen sie nur den Kopf hängen);
// count: countGrades() oder null; note: Gedanke aus Chessies Heft (setNote);
// actions: [{ label, run }], der erste ist der Hauptknopf. Jeder Knopf schliesst zuerst das Fenster.
// beside: Platz der Tafeln neben dem Brett (.explain-slot). Dann steht das Fenster dort (am Handy hoch unter dem Brett) statt über
// dem Brett, und das Brett bleibt frei: So sieht man das Matt, während das Fenster offen ist
let home = null;              // wo das Fenster sonst steht: über dem Brett
export function showResult(box, result, { image = '', dancers = [], weepers = null, count = null, note = null, actions = [], beside = null } = {}) {
  box.replaceChildren();
  home ||= box.parentNode;
  if (box.parentNode !== (beside || home)) (beside || home).append(box);
  box.className = `notice-result ${result.kind}${beside ? ' beside' : ''}`;
  box.closest('.chess-layout')?.classList.toggle('is-end', Boolean(beside));
  const card = add(box, 'div', 'notice-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'noticeTitle');
  card.setAttribute('aria-describedby', 'noticeText');
  const close = add(card, 'button', 'notice-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', t('Fenster schliessen'));
  if (dancers.length) {
    const row = add(card, 'div', 'notice-dance');
    dancers.forEach((src, i) => { const picture = add(row, 'img', 'notice-dancer'); picture.src = src; picture.alt = ''; picture.style.setProperty('--i', i); });
  } else if (weepers) {
    // jede Figur ist ein Ausschnitt aus dem Blatt; die Bilder ANIM.weep wechseln in notice.css (notice-weep)
    const row = add(card, 'div', 'notice-dance notice-weep');
    for (const [name, value] of [['--cell', UNIT.width], ['--col', ANIM.weep[0]], ['--sheet-w', SHEET.width], ['--sheet-h', SHEET.height]]) row.style.setProperty(name, value);
    weepers.types.forEach((type, i) => {
      const figure = add(row, 'span', 'notice-weeper');
      figure.style.backgroundImage = `url("${weepers.sheet}")`;
      figure.style.setProperty('--i', i);
      figure.style.setProperty('--row', unitRow(weepers.color, type));
    });
  } else if (image) { const picture = add(card, 'img', 'notice-king'); picture.src = image; picture.alt = ''; }
  add(card, 'h2', 'notice-title', result.title).id = 'noticeTitle';
  add(card, 'p', 'notice-word', result.word);
  add(card, 'p', 'notice-text', result.text).id = 'noticeText';
  if (count && count.moves) {
    const list = add(card, 'dl', 'notice-count');
    // (Einzahl und Mehrzahl sind auf Deutsch gleich, auf Englisch nicht: Darum steht es hier und nicht im Wörterbuch)
    const names = isEnglish() ? ['Moves', 'Good', 'Inaccurate', 'Mistakes', 'Blunders'] : ['Züge', 'Gut', 'Ungenau', 'Fehler', 'Patzer'];
    for (const [i, key] of ['moves', 'good', 'loose', 'mistakes', 'blunders'].entries()) {
      const item = add(list, 'div');
      add(item, 'dt', '', names[i]);
      add(item, 'dd', '').dataset.count = key;
    }
    setCounts(box, count);
  }
  const row = add(card, 'div', 'notice-buttons');
  actions.forEach((action) => addAction(box, action));
  setNote(box, note);
  close.onclick = () => hideResult(box);
  box.onclick = (event) => { if (event.target === box) hideResult(box); };
  // die Tabulatortaste bleibt im Fenster
  box.onkeydown = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); hideResult(box); }
    if (event.key !== 'Tab') return;
    const all = [...box.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    all[(at + (event.shiftKey ? -1 : 1) + all.length) % all.length]?.focus({ preventScroll: true });
    event.preventDefault();
  };
  box.hidden = false;
  card.onscroll = () => tellMore(card);
  watch ||= new ResizeObserver(([{ target }]) => fit(target));
  watch.observe(box);
  fit(box);
  row.querySelector('button')?.focus({ preventScroll: true });
}

// Grosse Schrift am Handy: Das Fenster ist höchstens so hoch wie der Platz am Brett (notice.css). Passt nicht alles hinein, fallen
// zuerst die Figuren und, steht ein Gedanke aus dem Heft da, der lange Satz weg (tight). Was dann noch zu rollen bleibt, kündigt ein
// Pfeil über den Knöpfen an (more), bis man unten ist
let watch = null;
function fit(box) {
  const card = box.querySelector('.notice-card');
  if (!card || box.hidden) return;
  card.classList.remove('tight');
  card.classList.toggle('tight', card.scrollHeight > card.clientHeight + 1);
  tellMore(card);
}
const tellMore = (card) => card.classList.toggle('more', card.scrollHeight - card.scrollTop - card.clientHeight > 3);

// ein Knopf im Schlussfenster; key: Name, unter dem ihn ein zweiter Aufruf nur neu beschriftet; before: Beschriftung des
// Knopfs, vor den er kommt (sonst ans Ende)
export function addAction(box, { label, run, key = label }, before = '') {
  const row = box.querySelector('.notice-buttons');
  if (!row) return;
  const all = [...row.children], same = all.find((node) => node.dataset.key === key);
  if (same) { same.textContent = label; return; }
  row.insertBefore(actionButton(box, row, { label, run, key }, all.length ? '' : 'primary'), all.find((node) => node.textContent === before) || null);
}
function actionButton(box, parent, { label, run, key }, className = '') {
  const button = add(parent, 'button', className, label);
  button.type = 'button';
  button.dataset.key = key;
  button.onclick = () => { hideResult(box); run(); };
  return button;
}

// Ein Gedanke aus Chessies Heft in einem eigenen Feld über den Knöpfen: note { kind: 'again' | 'praise', text, action: { label, run }
// (zur Lektion, der Knopf steht im Feld) oder null }, null nimmt ihn weg.
// late: Das Fenster ist schon offen. Dann wächst es nach oben, und die Knöpfe bleiben unter dem Finger, wo sie sind; fehlt dafür der
// Platz oder rücken sie in der Zeile zusammen, nehmen sie einen Augenblick lang nichts an
export function setNote(box, note, late = false) {
  const card = box.querySelector('.notice-card'), row = box.querySelector('.notice-buttons'), old = card?.querySelector('.notice-note');
  if (!row || ((old?.dataset.kind || '') === (note?.kind || '') && (old?.dataset.text || '') === (note?.text || ''))) return;
  const stay = [...row.children], spots = () => stay.map((button) => button.getBoundingClientRect()), before = late ? spots() : [];
  old?.remove();
  if (note) {
    const field = document.createElement('div');
    field.className = `notice-note ${note.kind}`;
    Object.assign(field.dataset, { kind: note.kind, text: note.text });
    if (note.kind === 'praise') { const star = add(field, 'img', 'notice-star'); star.src = 'pixel/star.png'; star.alt = ''; }
    add(field, 'p', '', note.text);
    card.insertBefore(field, row);
    if (note.action) actionButton(box, field, { ...note.action, key: 'lesson' });
  }
  fit(box);
  if (!late || !stay.length) return;
  // getBoundingClientRect misst auf dem Bildschirm, translate in der Schriftgrösse der Seite (Zoom)
  const zoom = card.getBoundingClientRect().height / card.offsetHeight || 1, lift = (px) => { card.style.translate = `0 ${Math.min(0, px)}px`; };
  const shift = (parseFloat(card.style.translate.split(' ')[1]) || 0) + (before[0].top - spots()[0].top) / zoom;
  lift(shift);
  lift(shift + Math.max(0, box.getBoundingClientRect().top + 2 - card.getBoundingClientRect().top) / zoom);
  if (!spots().some((now, i) => Math.abs(now.top - before[i].top) > 1 || Math.abs(now.left - before[i].left) > 1)) return;
  row.classList.add('is-late');
  setTimeout(() => row.classList.remove('is-late'), LATE_MS);
}

// der letzte Zug wird oft erst eingestuft, wenn das Fenster schon offen ist
export function setCounts(box, count) {
  box.querySelectorAll('[data-count]').forEach((node) => { node.textContent = String(count[node.dataset.count]); });
}

export function hideResult(box) {
  box.hidden = true;
  box.replaceChildren();
  box.closest('.chess-layout')?.classList.remove('is-end');
}

// Klick aufs Brett, solange das Fenster daneben offen ist: Es zeigt kurz, wo es weitergeht, und behält den Fokus
export function nudgeResult(box) {
  const card = box.querySelector('.notice-card'), held = box.contains(document.activeElement) ? document.activeElement : box.querySelector('.notice-buttons button');
  if (!card) return;
  card.classList.remove('nudge');
  card.getBoundingClientRect();                             // neu ansetzen, auch beim zweiten Klick
  card.classList.add('nudge');
  setTimeout(() => { if (!box.hidden && held?.isConnected) held.focus({ preventScroll: true }); });
}

let timer = 0;
// Wo steht die Einblendung? rows: Reihen, um die es geht, 0 oben bis 7 unten auf dem Bildschirm. Oben oder unten, wo weniger davon
// liegt (gleich viele: Das erste Feld zählt); verdeckte sie an beiden Orten eines davon, in der Mitte. tall: kleines Brett, dort
// deckt sie drei Reihen statt zwei
export function eventPlace(rows, tall = false) {
  const upper = rows.filter((row) => row < 4).length * 2, low = upper === rows.length ? rows[0] < 4 : upper > rows.length;
  const spots = { '': tall ? [0, 1, 2] : [0, 1], low: tall ? [5, 6, 7] : [6, 7], mid: [3, 4] }, hidden = (spot) => rows.filter((row) => spots[spot].includes(row)).length;
  return [low ? 'low' : '', low ? '' : 'low', 'mid'].reduce((best, spot) => (hidden(spot) < hidden(best) ? spot : best));
}

// kurze Einblendung; Klicks gehen durch sie hindurch aufs Brett. place: '' oben, 'low' unten, 'mid' in der Mitte (eventPlace)
// hold(): Solange die Stimme noch spricht, bleibt sie stehen, höchstens sechs Sekunden länger
export function showEvent(box, event, { place = '', hold = () => false } = {}) {
  clearTimeout(timer);
  box.replaceChildren();
  box.className = `notice-event ${place}`.trim();
  add(box, 'strong', '', event.title);
  add(box, 'span', '', event.text);
  box.hidden = false;
  const end = (left) => { if (left && hold()) timer = setTimeout(end, 250, left - 1); else hideEvent(box); };
  timer = setTimeout(end, EVENT_MS, 24);
}

export function hideEvent(box) {
  clearTimeout(timer);
  box.hidden = true;
}
