// Aussehen von Brett und Figuren, frei kombiniert: jedes Brett mit jedem Figurensatz. Gewählt wird im Fenster „Aussehen“
// (index.html #looks, Knopf in der Kopfzeile) und gespeichert als chessie-look = „Brett-Figuren“, z. B. turnier-staunton. Was gilt,
// entscheidet index.html vor dem ersten Zeichnen (ohne Wahl: im Dezember Schnee und Weihnachten, sonst Stein und Klassisch)
// und schreibt es an <html>:
//   data-board   stein | nussbaum | eiche | turnier | schnee
//   data-pieces  klassisch | weihnachten | bayrisch | staunton | turnier
//   data-winter  on im Dezember: Nur dann sind Schnee und Weihnachten (WINTERLY) wählbar und zu sehen
//   data-season  xmas bei den Figuren Weihnachten: Mützen, Rentiere, Schellen (board-pixel.js, sound.js)
//   data-snow    on beim Brett Schnee: Dann fallen auch Flocken (snow.js)
// Die Bilder werden beim Laden gewählt, darum lädt die Seite nach einer neuen Wahl neu.
import { t } from './lang.js';

export const LOOK_STORE = 'chessie-look';
export const BOARDS = [['stein', t('Stein')], ['nussbaum', t('Nussbaum')], ['eiche', t('Eiche')], ['turnier', t('Turnier grün')], ['schnee', t('Schnee')]];
export const PIECES = [['klassisch', t('Klassisch')], ['weihnachten', t('Weihnachten')], ['bayrisch', t('Bayrisch')], ['staunton', t('Staunton')], ['turnier', t('Turnier schwarz-weiss')]];
export const WINTERLY = ['schnee', 'weihnachten'];
const data = globalThis.document?.documentElement.dataset ?? {};
export const BOARD_IMAGE = { schnee: 'board-xmas', turnier: 'board-turnier', nussbaum: 'board-nussbaum', eiche: 'board-eiche' }[data.board] ?? 'board';
export const XMAS = data.season === 'xmas';
export const SNOW = data.snow === 'on';
export const BAYERN = data.pieces === 'bayrisch';      // die Figuren in Tracht; die Bauern haben Handböller (salute.js)
// gedrechselte Schachfiguren ohne Waffen und Zauber, mit Klängen aus Holz: 'staunton' oder 'turnier' (so heissen auch ihre Bilder), sonst ''
export const WOOD = ['staunton', 'turnier'].find((id) => id === data.pieces) ?? '';
// was heute zur Wahl steht: ausserhalb des Dezembers ohne Schnee und Weihnachten
export const choices = (list, winter = data.winter === 'on') => list.filter(([id]) => winter || !WINTERLY.includes(id));

// Knopf und Fenster: zwei Radiogruppen, Brett und Figuren. Eine Karte wählt nur vor (Klick, Leertaste, Pfeiltasten); die Figuren
// stehen dabei immer auf dem vorgewählten Brett. Erst „Übernehmen“ oder Enter auf einer Karte gilt; Esc, ein Klick daneben und
// „Schliessen“ ändern nichts. picked(board, pieces): etwas Neues ist gewählt
export function initLooks(button, dialog, picked) {
  if (!dialog.querySelector('.looks-apply')) return;       // eine ältere index.html aus dem Zwischenspeicher: dann ohne Fenster, aber mit Brett
  const now = [data.board ?? 'stein', data.pieces ?? 'klassisch'], want = [...now];
  // die nächste Karte in der Reihe darunter (turn 1) oder darüber (−1), nach der letzten Reihe wieder die erste; wie viele
  // nebeneinander liegen, hängt von der Breite ab
  const inRow = (cards, card, turn) => {
    const rows = [...new Set(cards.map((one) => one.offsetTop))].sort((a, b) => a - b), top = rows.at((rows.indexOf(card.offsetTop) + turn) % rows.length);
    const off = (one) => Math.abs(one.offsetLeft + one.offsetWidth / 2 - card.offsetLeft - card.offsetWidth / 2);
    return cards.filter((one) => one.offsetTop === top).reduce((a, b) => (off(b) < off(a) ? b : a));
  };
  const apply = () => { dialog.close(); if (want.some((id, kind) => id !== now[kind])) picked(...want); };
  // Haken und Tab-Halt nachführen; die Bilder erst laden, wenn das Fenster offen ist
  const show = () => sets.forEach((cards, kind) => {
    for (const card of cards) {
      const on = card.dataset.look === want[kind], [board, figures] = card.querySelectorAll('img');
      card.setAttribute('aria-checked', String(on));
      card.tabIndex = on ? 0 : -1;
      if (!dialog.open) continue;
      const src = `pixel/look-brett-${kind ? want[0] : card.dataset.look}.png`;
      if (board.getAttribute('src') !== src) board.src = src;
      if (figures && !figures.getAttribute('src')) figures.src = `pixel/look-figuren-${card.dataset.look}.png`;
    }
  });
  const grids = dialog.querySelectorAll('.looks-grid');
  const sets = [BOARDS, PIECES].map((list, kind) => {
    const cards = choices(list).map(([id, name], index) => {
      const card = document.createElement('button'), view = document.createElement('span'), label = document.createElement('span');
      Object.assign(card, { type: 'button', className: 'look-card' });
      card.dataset.look = id;
      card.setAttribute('role', 'radio');
      view.className = 'look-view';
      for (let layer = 0; layer <= kind; layer++) view.append(Object.assign(document.createElement('img'), { alt: '', width: 150, height: 112 }));
      label.className = 'look-name';
      label.textContent = name;
      card.append(view, label);
      card.addEventListener('click', () => { want[kind] = id; show(); });
      card.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key], turn = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step && !turn && event.key !== 'Enter') return;
        event.preventDefault();          // Enter klickte sonst nur die Karte; und nichts davon geht ans Spiel dahinter
        event.stopPropagation();
        if (event.key === 'Enter') return apply();
        // liegen alle in einer Reihe, gehen auf/ab wie links/rechts
        const flat = cards.every((one) => one.offsetTop === card.offsetTop);
        const next = step || flat ? cards[(index + (step || turn) + cards.length) % cards.length] : inRow(cards, card, turn);
        next.focus();
        next.click();
      });
      return card;
    });
    grids[kind].append(...cards);
    return cards;
  });
  show();
  button.addEventListener('click', () => {
    want.splice(0, 2, ...now);          // eine verworfene Vorwahl gilt nicht mehr
    dialog.showModal();
    show();
    sets[0].find((card) => card.tabIndex === 0)?.focus();
  });
  dialog.querySelector('.looks-apply').addEventListener('click', apply);
  dialog.querySelector('.looks-close').addEventListener('click', () => dialog.close());
  // Klick daneben: Der dunkle Grund gehört zum Fenster, liegt aber ausserhalb seines Rahmens
  dialog.addEventListener('click', ({ target, clientX: x, clientY: y }) => {
    const box = dialog.getBoundingClientRect();
    if (target === dialog && (x < box.left || x > box.right || y < box.top || y > box.bottom)) dialog.close();
  });
}

// Wahl merken und die Seite neu laden; ?aussehen=… hätte sonst Vorrang
export function keepLook(board, pieces) {
  const look = `${board}-${pieces}`;
  try { localStorage.setItem(LOOK_STORE, look); } catch { /* ohne Speicher: gilt dann nur über die Adresse */ }
  const url = new URL(location.href), before = url.href;
  url.searchParams.delete('aussehen');
  try { if (localStorage.getItem(LOOK_STORE) !== look) throw 0; } catch { url.searchParams.set('aussehen', look); }
  // unterscheidet sich die Adresse nicht, spränge replace nur an die Stelle nach dem #
  if (url.href === before) location.reload(); else location.replace(url);
}
