// Aufgabe aus Foto (StatiCulator Web und BeamSmith Web): Bild verkleinern, an den Foto-Worker schicken (der
// Claude fragt) und das erkannte System übernehmen. Ohne eingerichteten Worker bleibt der Knopf ausgeblendet.
// Was je App anders ist, steht in ihrem js/photo-task.js: Auftrag an den Worker ("app"), wann die Antwort eine
// Trägeraufgabe ist, und wie sie ins System kommt.
import { t, t_, tr, lang } from './i18n.js';

// Adresse des Cloudflare Workers (Repo StatiCulator, Ordner worker/), nach dem Einrichten hier eintragen
const ENDPOINT = 'https://staticulator-foto.staticulator-foto-worker.workers.dev/';
// zum Testen überschreibbar, je App: localStorage.setItem('staticulator-photo-endpoint', 'http://localhost:8787')
// bzw. 'beamsmith-photo-endpoint'
const ENDPOINT_KEY = '-photo-endpoint';
// Bot-Schutz Cloudflare Turnstile: öffentlicher Site-Key des Widgets (der geheime Schlüssel liegt im Worker).
// Lokal (localhost) gilt der Testschlüssel von Cloudflare, der immer besteht; der hochgeladene Worker nimmt
// dessen Nachweise nicht an, lokal also gegen `wrangler dev` mit dem Test-Secret prüfen.
const TURNSTILE_SITEKEY = '0x4AAAAAAGSdZymlDoNTEDda';
const TURNSTILE_TEST_SITEKEY = '1x00000000000000000000AA';
const SITEKEY_KEY = '-turnstile-sitekey';
const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=photoTurnstileReady';
const TOKEN_WAIT_MS = 120000;
const MAX_EDGE = 1568; // längere Bildseite in px: reicht für Massketten, spart Zeit und Kosten
const JPEG_QUALITY = 0.86;
const TIMEOUT_MS = 180000;

const $ = (id) => document.getElementById(id);
const PICK_TEXT = t_('Foto wählen, hineinziehen oder mit Strg+V einfügen …');
const OFFLINE_TEXT = t_('Aus Foto braucht eine Internetverbindung.');
// ohne Netz (Browser meldet offline): Hinweis gleich beim Öffnen, „Auswerten“ bleibt gesperrt
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

// Feste Fehlermeldungen des Foto-Workers (Repo StatiCulator, worker/src/index.js, Feld data.error). Der Worker
// antwortet immer deutsch; übersetzt wird hier bei der Anzeige mit t(). Die Liste markiert die Texte nur für
// tools/i18n-check.mjs (t() erkennt auch den Text mit der Zahl über den Eintrag mit ${0}). Ändert sich ein Text im
// Worker, hier nachführen – sonst erscheint er auf Englisch deutsch.
export const WORKER_ERRORS = [
  t_('Diese Seite darf den Foto-Import nicht verwenden.'),
  t_('Ungültige Anfrage.'),
  t_('Der Foto-Import ist im Moment nicht verfügbar. Bitte die Aufgabe von Hand eingeben.'),
  t_('Kein Bild erhalten (JPG, PNG oder WebP).'),
  t_('Das Bild ist zu gross.'),
  t_('Die KI hat die Auswertung dieses Fotos abgelehnt.'),
  t_('Die Auswertung wurde nicht fertig. Bitte noch einmal versuchen.'),
  t_('Die KI hat keine brauchbare Antwort geliefert. Bitte noch einmal versuchen.'),
  t_('Der Foto-Import ist für heute ausgeschöpft (gemeinsames Tageslimit aller Nutzer). Bitte morgen wieder versuchen oder die Aufgabe von Hand eingeben.'),
  t_`Du hast heute schon ${0} Fotos auswerten lassen. Bitte morgen wieder versuchen.`,
  t_('Die Sicherheitsprüfung fehlt. Bitte die Seite neu laden und es noch einmal versuchen.'),
  t_('Die Sicherheitsprüfung ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.'),
  t_('Die Sicherheitsprüfung ist fehlgeschlagen. Bitte noch einmal versuchen.'),
  t_('Der Foto-Import ist im Moment ausgelastet. Bitte später wieder versuchen oder die Aufgabe von Hand eingeben.'),
  t_('Die KI konnte das Bild nicht verarbeiten. Bitte ein anderes Foto versuchen.'),
  t_('Die KI ist gerade überlastet. Bitte gleich noch einmal versuchen.'),
  t_('Die KI ist gerade nicht erreichbar. Bitte später noch einmal versuchen.'),
  t_('Unerwarteter Fehler im Foto-Import.'),
];

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

// Auftrag der App (wählt im Worker Anleitung und Antwortformat) und Prüfung der Antwort, aus initPhotoImport
const config = { app: '', isTask: () => false };

export function photoEndpoint() {
  return stored(config.app + ENDPOINT_KEY) || ENDPOINT;
}

function turnstileSitekey() {
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  return stored(config.app + SITEKEY_KEY) || (local ? TURNSTILE_TEST_SITEKEY : TURNSTILE_SITEKEY);
}

let image = null; // { base64, mediaType, url }
let running = null; // { controller, timer, timeout, started }
const turnstile = { loading: null, widget: null, token: null, waiters: [] };

// app: Auftrag an den Worker ("staticulator" bzw. "beamsmith"); isTask(task): ist die Antwort eine Trägeraufgabe?
// apply(task) übernimmt das erkannte System in die App (wirft bei ungültigen Daten) und gibt die Teile der Aufgabe
// zurück, die die App nicht darstellen kann (Liste kurzer Texte, sonst nichts)
export function initPhotoImport({ app, isTask, apply }) {
  const button = $('photoButton');
  if (!button) return;
  config.app = app;
  config.isTask = isTask;
  button.hidden = !photoEndpoint();
  const dialog = $('photoDialog');
  const open = () => {
    if (dialog.open) return;
    showOnline();
    dialog.showModal();
    // Bot-Schutz schon beim Öffnen starten: bis das Foto gewählt ist, liegt der Nachweis meist vor
    if (!offline()) ensureTurnstile().catch(() => {});
  };
  // Netz weg oder wieder da, während der Dialog offen ist
  const onlineChanged = () => {
    if (!dialog.open || running) return;
    showOnline();
    if (!offline()) ensureTurnstile().catch(() => {});
  };
  window.addEventListener('online', onlineChanged);
  window.addEventListener('offline', onlineChanged);
  button.addEventListener('click', open);
  $('photoInput').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    useFile(file);
  });
  // Bild aus der Zwischenablage (Strg+V): im Dialog direkt, sonst öffnet es den Dialog –
  // ausser beim Tippen in einem Eingabefeld der Seite
  document.addEventListener('paste', (event) => {
    if (button.hidden || running) return;
    const file = clipboardImage(event.clipboardData);
    if (!file) return;
    if (!dialog.open && event.target.closest && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    open();
    useFile(file);
  });
  // Bild ins Fotofeld ziehen (z. B. aus dem Explorer)
  const pick = $('photoPick');
  pick.addEventListener('dragover', (event) => {
    if (running || !event.dataTransfer || ![...event.dataTransfer.types].includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    pick.classList.add('dragging');
  });
  pick.addEventListener('dragleave', () => pick.classList.remove('dragging'));
  pick.addEventListener('drop', (event) => {
    pick.classList.remove('dragging');
    if (running || !event.dataTransfer) return;
    event.preventDefault();
    const file = [...event.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (file) useFile(file);
    else setStatus(t('Bitte eine Bilddatei hineinziehen (JPG oder PNG).'), 'error');
  });
  $('photoRun').addEventListener('click', () => run(apply));
  $('photoCancel').addEventListener('click', () => {
    stop();
    dialog.close();
  });
  dialog.addEventListener('close', stop);
  $('importClose').addEventListener('click', hideImportNotice);
  $('photoRefToggle').addEventListener('click', () => setReferenceOpen($('photoRef').classList.contains('collapsed')));
  $('photoRefClose').addEventListener('click', hidePhotoReference);
  $('photoRefImg').addEventListener('click', () => $('photoRefImg').classList.toggle('large'));
}

async function useFile(file) {
  if (!file || running) return;
  if (file.type && !file.type.startsWith('image/')) {
    setStatus(t('Das ist kein Bild. Bitte ein Foto oder einen Bildschirmausschnitt (JPG oder PNG) verwenden.'), 'error');
    return;
  }
  setStatus(t('Foto wird vorbereitet …'));
  try {
    setImage(await prepareImage(file));
    showOnline();
  } catch (error) {
    setImage(null);
    setStatus(t('Dieses Bild kann der Browser nicht lesen. Bitte als JPG oder PNG versuchen.'), 'error');
  }
}

function clipboardImage(data) {
  if (!data) return null;
  const item = [...(data.items || [])].find((entry) => entry.kind === 'file' && entry.type.startsWith('image/'));
  if (item) return item.getAsFile();
  return [...(data.files || [])].find((file) => file.type.startsWith('image/')) || null;
}

function setImage(next) {
  if (image && image.url) URL.revokeObjectURL(image.url);
  image = next;
  const preview = $('photoPreview');
  preview.hidden = !image;
  if (image) preview.src = image.url;
  else preview.removeAttribute('src');
  $('photoPickText').textContent = image ? t('Anderes Foto wählen, hineinziehen oder einfügen …') : t(PICK_TEXT);
  updateRun();
}

function updateRun() {
  $('photoRun').disabled = !image || !!running || offline();
  $('photoHint').disabled = !!running;
  $('photoInput').disabled = !!running;
}

// Status leeren bzw. ohne Netz den Hinweis zeigen; Knopf „Auswerten“ danach
function showOnline() {
  setStatus(offline() ? t(OFFLINE_TEXT) : '', offline() ? 'error' : '');
  updateRun();
}

function setStatus(text, kind = '') {
  const status = $('photoStatus');
  status.hidden = !text;
  status.textContent = text;
  status.className = `photo-status${kind ? ` ${kind}` : ''}`;
}

// Bild in ein JPG mit höchstens MAX_EDGE px umwandeln; <img> dreht Handyfotos nach den EXIF-Angaben
async function prepareImage(file) {
  const source = URL.createObjectURL(file);
  try {
    // onload statt decode(): decode() wartet in Hintergrund-Tabs, bis die Seite sichtbar ist
    const picture = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Bild nicht lesbar'));
      element.src = source;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(picture.naturalWidth, picture.naturalHeight));
    const width = Math.max(1, Math.round(picture.naturalWidth * scale));
    const height = Math.max(1, Math.round(picture.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; // durchsichtige PNGs auf Weiss
    context.fillRect(0, 0, width, height);
    context.drawImage(picture, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', JPEG_QUALITY));
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return { base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mediaType: 'image/jpeg', url: URL.createObjectURL(blob) };
  } finally {
    URL.revokeObjectURL(source);
  }
}

async function run(apply) {
  const endpoint = photoEndpoint();
  if (!image || running || !endpoint) return;
  if (offline()) {
    showOnline();
    return;
  }
  const controller = new AbortController();
  running = { controller, started: Date.now(), timer: null, timeout: null };
  updateRun();
  // Nachweis von Turnstile holen (meist schon da; sonst erscheint im Dialog ein Kästchen zum Anklicken)
  let token = '';
  try {
    if (!turnstile.token) setStatus(t('Sicherheitsprüfung läuft …'), 'busy');
    token = await turnstileToken(controller.signal);
  } catch (error) {
    finish();
    if (!controller.signal.aborted) setStatus(error.message, 'error');
    return;
  }
  const started = Date.now();
  const tick = () => setStatus(tr`Die KI liest die Aufgabe … ${Math.round((Date.now() - started) / 1000)} s (meist 20–60 s)`, 'busy');
  running.started = started;
  running.timer = setInterval(tick, 1000);
  running.timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  tick();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // lang ('de' | 'en'): Sprache der App, damit der Worker die Hinweise der KI in dieser Sprache liefern kann
      body: JSON.stringify({ app: config.app, image: image.base64, mediaType: image.mediaType, hint: $('photoHint').value.trim(), turnstile: token, lang: lang() }),
      signal: controller.signal,
    });
    // jeder Nachweis gilt nur einmal: für den nächsten Versuch gleich einen neuen holen
    resetTurnstile();
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (!response.ok || !data || !data.ok) {
      // Fehlertext des Workers (immer deutsch, siehe WORKER_ERRORS) in der Sprache der App
      throw new Error(data && data.error ? t(data.error) : tr`Der Foto-Import antwortet nicht richtig (Fehler ${response.status}).`);
    }
    const task = data.task || {};
    const notes = textList(task.hinweise);
    if (task.erkannt === false || !config.isTask(task)) {
      throw new Error(`${t('Auf dem Foto wurde keine Trägeraufgabe erkannt.')}${notes.length ? ` ${notes.join(' ')}` : ''}`);
    }
    const lost = textList(apply(task));
    finish();
    $('photoDialog').close();
    // das Foto bleibt über der Skizze zum Vergleichen (die Vorschau gibt ihre Bildadresse dorthin ab)
    const url = image.url;
    image = null;
    setImage(null);
    showPhotoReference(url);
    $('photoHint').value = '';
    showImportNotice(notes, data.remaining, lost);
  } catch (error) {
    const aborted = error && error.name === 'AbortError';
    const timedOut = aborted && Date.now() - started >= TIMEOUT_MS - 50;
    if (aborted) resetTurnstile();
    finish();
    if (aborted && !timedOut) return; // vom Nutzer abgebrochen
    const offline = error instanceof TypeError;
    setStatus(timedOut ? t('Die Auswertung hat zu lange gedauert. Bitte noch einmal versuchen.')
      : offline ? t('Der Foto-Import ist nicht erreichbar. Besteht eine Internetverbindung?')
        : error.message, 'error');
  }
}

// ---------- Cloudflare Turnstile ----------

// Skript einmal laden und das Widget im Dialog anlegen; ohne Site-Key gibt es keinen Bot-Schutz
function ensureTurnstile() {
  const sitekey = turnstileSitekey();
  if (!sitekey) return Promise.resolve(false);
  if (!turnstile.loading) {
    turnstile.loading = new Promise((resolve, reject) => {
      window.photoTurnstileReady = () => resolve();
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.onerror = () => {
        turnstile.loading = null;
        reject(new Error(t('Die Sicherheitsprüfung von Cloudflare lässt sich nicht laden (Werbeblocker oder keine Verbindung?).')));
      };
      document.head.appendChild(script);
    }).then(() => {
      turnstile.widget = window.turnstile.render($('photoTurnstile'), {
        sitekey,
        size: 'flexible',
        appearance: 'interaction-only', // nur sichtbar, wenn Cloudflare wirklich nachfragen muss
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        language: lang(), // Texte des Kästchens in der Sprache der App
        callback: (token) => {
          turnstile.token = token;
          turnstile.waiters.splice(0).forEach((waiter) => waiter.resolve(token));
        },
        'expired-callback': () => { turnstile.token = null; },
        'error-callback': () => { turnstile.token = null; },
      });
      return true;
    });
  }
  return turnstile.loading;
}

async function turnstileToken(signal) {
  if (!(await ensureTurnstile())) return '';
  if (turnstile.token) return turnstile.token;
  return new Promise((resolve, reject) => {
    const waiter = { resolve: (token) => { clearTimeout(timer); resolve(token); } };
    const timer = setTimeout(() => {
      turnstile.waiters = turnstile.waiters.filter((w) => w !== waiter);
      reject(new Error(t('Die Sicherheitsprüfung wurde nicht abgeschlossen. Bitte das Kästchen anklicken oder die Seite neu laden.')));
    }, TOKEN_WAIT_MS);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      turnstile.waiters = turnstile.waiters.filter((w) => w !== waiter);
      reject(new DOMException('Abgebrochen', 'AbortError'));
    });
    turnstile.waiters.push(waiter);
  });
}

function resetTurnstile() {
  turnstile.token = null;
  if (turnstile.widget !== null && window.turnstile) window.turnstile.reset(turnstile.widget);
}

function finish() {
  if (!running) return;
  clearInterval(running.timer);
  clearTimeout(running.timeout);
  running = null;
  updateRun();
}

function stop() {
  if (!running) return;
  running.controller.abort();
  finish();
  setStatus('');
}

// nur nicht leere Texte einer Liste (Antwort der KI, Rückgabe von apply)
function textList(value) {
  return Array.isArray(value) ? value.filter((text) => typeof text === 'string' && text.trim()).map((text) => text.trim()) : [];
}

function fillList(list, texts) {
  list.replaceChildren(...texts.map((text) => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  list.hidden = !texts.length;
}

// Hinweis über den Eingaben: bleibt, bis er geschlossen oder ein anderes System geladen wird. lost: was die App
// nicht darstellen kann (eigener Abschnitt, nur wo die Seite ihn hat)
export function showImportNotice(notes, remaining, lost = []) {
  fillList($('importNotes'), notes);
  const lostBox = $('importLost');
  if (lostBox) {
    fillList($('importLostList'), lost);
    lostBox.hidden = !lost.length;
  }
  const left = $('importRemaining');
  left.hidden = !Number.isFinite(remaining);
  if (Number.isFinite(remaining)) left.textContent = remaining === 1 ? tr`Heute noch ${remaining} Foto möglich.` : tr`Heute noch ${remaining} Fotos möglich.`;
  $('importNotice').hidden = false;
}

export function hideImportNotice() {
  const notice = $('importNotice');
  if (notice) notice.hidden = true;
}

// Originalfoto über der Skizze: auf- und zuklappbar, Klick aufs Bild vergrössert; weg mit ✕ oder beim nächsten System
let referenceUrl = null;

function showPhotoReference(url) {
  if (referenceUrl && referenceUrl !== url) URL.revokeObjectURL(referenceUrl);
  referenceUrl = url;
  $('photoRefImg').src = url;
  $('photoRefImg').classList.remove('large');
  $('photoRef').hidden = false;
  setReferenceOpen(true);
}

function setReferenceOpen(open) {
  $('photoRef').classList.toggle('collapsed', !open);
  $('photoRefToggle').setAttribute('aria-expanded', String(open));
}

export function hidePhotoReference() {
  const box = $('photoRef');
  if (!box) return;
  box.hidden = true;
  $('photoRefImg').removeAttribute('src');
  if (referenceUrl) URL.revokeObjectURL(referenceUrl);
  referenceUrl = null;
}

// anderes System geladen: Hinweis und Foto gehören nicht mehr dazu
export function resetImport() {
  hideImportNotice();
  hidePhotoReference();
}
