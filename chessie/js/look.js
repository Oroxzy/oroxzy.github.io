// Aussehen von Brett und Figuren: sieben zur Auswahl. Gewählt wird im Fenster „Aussehen“ (index.html #looks, Knopf in der
// Kopfzeile) und gespeichert als chessie-look. Welches gilt, entscheidet index.html vor dem ersten Zeichnen (ohne Wahl: im
// Dezember Weihnachten, sonst Klassisch) und schreibt es an <html>:
//   data-look    klassisch | weihnachten | bayrisch | bayrischschnee | holz | staunton | turnier
//   data-season  xmas nur bei Weihnachten: Mützen, Rentiere, Schellen (board-pixel.js, sound.js)
//   data-snow    on, wenn Schnee auf dem Brett liegt und Flocken fallen (snow.js): Weihnachten und Bayrisch im Schnee
// Die Bilder werden beim Laden gewählt, darum lädt die Seite nach einer neuen Wahl neu.
export const LOOK_STORE = 'chessie-look';
export const LOOKS = [['klassisch', 'Klassisch'], ['weihnachten', 'Weihnachten'], ['bayrisch', 'Bayrisch'], ['bayrischschnee', 'Bayrisch im Schnee'], ['holz', 'Holzfiguren'], ['staunton', 'Staunton'], ['turnier', 'Turnier schwarz-weiss']];
const data = globalThis.document?.documentElement.dataset ?? {};
export const XMAS = data.season === 'xmas';
export const SNOW = data.snow === 'on';
export const BAYERN = /^bayrisch/.test(data.look ?? '');      // die Figuren in Tracht; die Bauern haben Handböller (salute.js)
// gedrechselte Schachfiguren ohne Waffen und Zauber, mit Klängen aus Holz: 'holz', 'staunton' oder 'turnier' (so heissen auch ihre Bilder), sonst ''
export const WOOD = ['holz', 'staunton', 'turnier'].find((id) => id === data.look) ?? '';

// Knopf und Fenster. Ein Klick auf eine Karte wählt sofort und schliesst; ohne Wahl schliessen Esc, ein Klick daneben und der
// Knopf „Schliessen“. Pfeiltasten wandern durch die Karten, Enter oder Leertaste wählt. picked(id): etwas Neues ist gewählt
export function initLooks(button, dialog, picked) {
  const grid = dialog.querySelector('.looks-grid'), now = data.look ?? 'klassisch';
  // die nächste Karte in der Reihe darunter (turn 1) oder darüber (−1), nach der letzten Reihe wieder die erste; wie viele
  // nebeneinander liegen, hängt von der Breite ab
  const inRow = (card, turn) => {
    const rows = [...new Set(cards.map((one) => one.offsetTop))].sort((a, b) => a - b), top = rows.at((rows.indexOf(card.offsetTop) + turn) % rows.length);
    const off = (one) => Math.abs(one.offsetLeft + one.offsetWidth / 2 - card.offsetLeft - card.offsetWidth / 2);
    return cards.filter((one) => one.offsetTop === top).reduce((a, b) => (off(b) < off(a) ? b : a));
  };
  const cards = LOOKS.map(([id, name], index) => {
    const card = document.createElement('button'), image = document.createElement('img'), label = document.createElement('span');
    Object.assign(card, { type: 'button', className: 'look-card', tabIndex: id === now ? 0 : -1 });
    card.dataset.look = id;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(id === now));
    Object.assign(image, { alt: '', width: 150, height: 112 });
    label.className = 'look-name';
    label.textContent = name;
    card.append(image, label);
    card.addEventListener('click', () => { dialog.close(); if (id !== now) picked(id); });
    card.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key], turn = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step && !turn) return;
      event.preventDefault();
      event.stopPropagation();
      (step ? cards[(index + step + cards.length) % cards.length] : inRow(card, turn)).focus();
    });
    return card;
  });
  grid.append(...cards);
  button.addEventListener('click', () => {
    for (const card of cards) card.firstChild.src = `pixel/look-${card.dataset.look}.png`;       // erst jetzt laden
    dialog.showModal();
    cards.find((card) => card.dataset.look === now)?.focus();
  });
  dialog.querySelector('.looks-close').addEventListener('click', () => dialog.close());
  // Klick daneben: Der dunkle Grund gehört zum Fenster, liegt aber ausserhalb seines Rahmens
  dialog.addEventListener('click', ({ target, clientX: x, clientY: y }) => {
    const box = dialog.getBoundingClientRect();
    if (target === dialog && (x < box.left || x > box.right || y < box.top || y > box.bottom)) dialog.close();
  });
}

// Wahl merken und die Seite neu laden; ?aussehen=… und ?weihnachten=… hätten sonst Vorrang
export function keepLook(id) {
  try { localStorage.setItem(LOOK_STORE, id); } catch { /* ohne Speicher: gilt dann nur über die Adresse */ }
  const url = new URL(location.href), before = url.href;
  url.searchParams.delete('weihnachten');
  url.searchParams.delete('aussehen');
  try { if (localStorage.getItem(LOOK_STORE) !== id) throw 0; } catch { url.searchParams.set('aussehen', id); }
  // unterscheidet sich die Adresse nicht, spränge replace nur an die Stelle nach dem #
  if (url.href === before) location.reload(); else location.replace(url);
}
