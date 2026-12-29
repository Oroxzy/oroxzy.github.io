// Klänge (web/sounds, erzeugt mit tools/klaenge.ps1). Nach aussen vor allem:
//   initSound(button)  macht den Knopf zum Schalter „Ton an/aus“ und lädt die Klänge im Hintergrund
//   sfx(name)          spielt einen Klang; wirft nie und tut ohne Ton nichts
//   readySound()       weckt den Ton schon beim Klick, damit der erste Knall gleich danach nicht zu spät kommt
//   shot(delay, …)     ein Böllerschuss auf die Tausendstel genau (nur im bayrischen Aussehen)
// Beim Laden werden Stille am Anfang und Ende abgeschnitten und alle Klänge auf dieselbe Lautheit gebracht;
// wie laut ein Klang dann im Spiel ist, steht in SOUNDS.

import { t } from './lang.js';
import { XMAS, BAYERN, WOOD } from './look.js';

const STORE = 'chessie-sound';
const FOLDER = 'sounds/';
const SILENCE = 0.012;        // darunter gilt ein Wert als Stille
const LOUDNESS = 0.2;         // Ziel: Effektivwert der lautesten 50 ms
const GLOW_GAP_MS = 4000;
const LATE_MS = 600;          // ist ein Klang so spät noch nicht geladen, fällt er weg
// Böllerschuss im bayrischen Aussehen (shot): eine Aufnahme, für jeden Bauern etwas anders in Höhe, Lautstärke und Ort
const BANG = 'boeller';
const BANG_PITCH = [1, 0.95, 1.04, 0.98, 1.06, 0.93, 1.02, 0.96], BANG_LOUD = [1, 0.92, 0.97, 0.9, 0.96, 0.93, 0.91, 1];
// Verstärkung der Aufnahme, gemessen so, wie das Ohr hört (K-Bewertung, lauteste 100 ms): Beim Schlagen ist der Knall so laut wie
// Speer und Schwert (capture, im Mittel −14 dB), eher etwas darüber (−12 dB), denn er hat mehr Tiefen, und kleine Lautsprecher
// schlucken sie. Die ganze Reihe des Saluts ist zusammen so laut wie ein solcher Schlag (−14 dB)
const BANG_SOLO = 0.92, BANG_ROW = 0.5;

// name → { files, gain }; mehrere Dateien wechseln sich ab. Die Holzfiguren haben eigene, sanfte Klänge (Filz auf Holz) statt Stiefeln,
// Schwertern und Blitzen. Weil measure alle Klänge gleich laut macht, sind sie erst mit eigenen gain-Werten (soft) leiser
const wood = (own, usual) => (WOOD ? own.map((file) => `holz_${file}.wav`) : usual), soft = (own, usual) => (WOOD ? own : usual);
const GLIDE = ['gleiten_1', 'gleiten_2', 'gleiten_3'];
export const SOUNDS = {
  click: { files: ['click'], gain: 0.3 },
  select: { files: wood(['wahl_1', 'wahl_2', 'wahl_3'], ['select_1', 'select_2']), gain: soft(0.28, 0.4) },
  move: { files: wood(['zug_1', 'zug_2', 'zug_3'], ['move_1', 'move_2', 'move_3']), gain: soft(0.48, 0.75) },
  capture: { files: wood(['schlag_1', 'schlag_2', 'schlag_3'], ['capture_1', 'capture_2', 'capture_3']), gain: soft(0.75, 0.9) },
  crumble: { files: wood([], ['crumble_1', 'crumble_2']), gain: 0.7 },  // ein geschlagener Turm zerbröckelt
  zap: { files: wood([], ['zap_1', 'zap_2']), gain: 0.8 },            // Schlag von Läufer und Dame
  walk: { files: wood(GLIDE, ['walk_1', 'walk_2']), gain: soft(0.15, 0.35) },        // Schritte, starten mit der Bewegung
  gallop: { files: wood([], XMAS ? ['rentier_1', 'rentier_2'] : ['gallop']), gain: 0.4 },  // zu Weihnachten sind die Springer Rentiere: Schellen statt Hufe; der hölzerne hüpft, da gleitet nichts
  grind: { files: wood(GLIDE, ['grind']), gain: soft(0.15, 0.4) },
  castle: { files: wood(['rochade'], ['castle']), gain: soft(0.5, 0.85) },
  promote: { files: ['promote'], gain: 0.75 },
  check: { files: ['check'], gain: 0.7 },
  threat: { files: ['threat'], gain: 0.6 },
  tip: { files: ['tip'], gain: 0.5 },
  best: { files: ['best'], gain: 0.5 },
  missed: { files: ['missed'], gain: 0.5 },                 // Chance verpasst: nichts verdorben, also freundlich
  mistake: { files: ['mistake'], gain: 0.5 },
  blunder: { files: ['blunder'], gain: 0.65 },
  illegal: { files: ['illegal'], gain: 0.4 },
  glow: { files: ['glow.wav'], gain: 0.3 },                 // „Feenstaub“, wenn ein Knopf zu leuchten beginnt (tools/leucht-klang.mjs)
  undo: { files: ['undo'], gain: 0.4 },
  flip: { files: ['flip'], gain: 0.5 },
  newgame: { files: [BAYERN ? BANG : 'newgame'], gain: 0.6 },  // im bayrischen Aussehen statt des Trommelwirbels der Böllersalut (shot)
  win: { files: ['win'], gain: 0.8 },
  lose: { files: ['lose'], gain: 0.7 },
  draw: { files: ['draw'], gain: 0.65 },
};

// Grenzen des Tons ohne Stille und Verstärkung auf die Ziel-Lautheit. samples: Float32Array eines Kanals
export function measure(samples, rate, loudness = LOUDNESS) {
  let first = 0, last = samples.length - 1, peak = 0;
  while (first < samples.length && Math.abs(samples[first]) < SILENCE) first++;
  if (first === samples.length) return { start: 0, length: 0, gain: 0 };
  while (last > first && Math.abs(samples[last]) < SILENCE) last--;
  const step = Math.max(1, Math.round(rate * 0.05));
  let loudest = 0;
  for (let from = first; from <= last; from += step) {
    const to = Math.min(from + step, last + 1);
    let sum = 0;
    for (let i = from; i < to; i++) { sum += samples[i] * samples[i]; peak = Math.max(peak, Math.abs(samples[i])); }
    loudest = Math.max(loudest, Math.sqrt(sum / step));
  }
  // nicht über die Vollaussteuerung hinaus; sehr leise Aufnahmen höchstens vierfach, sonst wird ihr Rauschen laut
  return { start: first / rate, length: (last - first + 1) / rate, gain: Math.min(loudness / loudest, 0.98 / peak, 4) };
}

let on = true;
let context = null;
let loading = null;
const clips = new Map();      // Datei → { buffer, start, length, gain }
const lastFile = {};
const lastTime = {};
let glide = null;            // Holzfiguren: das Gleiten, das gerade klingt
let ends = 0;                // wann der letzte Klang verklungen ist, ohne „glow“
let quietUntil = 0;          // solange die Stimme spricht, sind die Klänge leiser

// Klänge für ms Millisekunden zurücknehmen (voice.js); 0 = wieder normal
export function soften(ms) { quietUntil = performance.now() + ms; }

async function loadClip(file) {
  const response = await fetch(FOLDER + (file.includes('.') ? file : `${file}.mp3`));
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  // entschlüsseln geht auch ohne Klick in die Seite; erst das Abspielen braucht ihn
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
  clips.set(file, { buffer, ...measure(buffer.getChannelData(0), buffer.sampleRate) });
}

function load() {
  if (!loading) {
    loading = Promise.all([...new Set(Object.values(SOUNDS).flatMap((s) => s.files))].map((file) => loadClip(file)
      .catch((error) => console.warn('Klang fehlt:', error.message))));
  }
  return loading;
}

// Auf dem iPhone heisst angehaltener Ton nach einem Tab-Wechsel oder gesperrtem Bildschirm nicht „suspended“, sondern „interrupted“
function wake() {
  if (!on || typeof AudioContext === 'undefined') return;
  if (!context) context = new AudioContext({ latencyHint: 'interactive' });
  if (context.state !== 'running') context.resume().catch(() => {});
}

export function readySound() { try { wake(); if (on) load(); } catch { /* ohne Ton */ } }

function start(name, file) {
  const clip = clips.get(file);
  if (!clip || !clip.length || !context) return;
  const source = context.createBufferSource();
  const volume = context.createGain();
  source.buffer = clip.buffer;
  volume.gain.value = clip.gain * SOUNDS[name].gain * (performance.now() < quietUntil ? 0.4 : 1);
  // kurz ausblenden, damit am Schnitt nichts knackt
  const end = context.currentTime + clip.length;
  volume.gain.setValueAtTime(volume.gain.value, Math.max(context.currentTime, end - 0.02));
  volume.gain.linearRampToValueAtTime(0, end);
  source.connect(volume).connect(context.destination);
  source.start(0, clip.start, clip.length);
  if (WOOD && ['walk', 'grind'].includes(name)) glide = volume;
  if (name !== 'glow') ends = Math.max(ends, performance.now() + clip.length * 1000);
}

// Das Gleiten dauert länger als der Weg der Figur: Steht oder trifft sie, klingt es in einer Zehntelsekunde aus
function settle() {
  if (!glide) return;
  const now = context.currentTime;
  glide.gain.cancelScheduledValues(now);
  glide.gain.setTargetAtTime(0, now, 0.03);
  glide = null;
}

// Ein Böllerschuss in delay Sekunden (Salut zu Beginn einer Partie: board-pixel.js salute, für jeden Bauern einer). color:
// Schwarz antwortet etwas tiefer und leiser; n: der wievielte seiner Seite; col: Spalte auf dem Schirm (0–7), von dort kommt der
// Knall; solo: ein einzelner Schuss beim Schlagen, gleich laut für beide Seiten, mit kürzerem Nachhall. Zurück kommt eine Funktion, die ihn absagt
export function shot(delay, { color = 'w', n = 0, col = 3.5, solo = false } = {}) {
  let source = null, off = false;
  const cancel = () => { off = true; try { source?.stop(); } catch { /* schon zu Ende */ } };
  try {
    if (!on || document.hidden) return cancel;
    const due = performance.now() + delay * 1000, black = color === 'b', who = (n + (black ? 3 : 0)) % 8;
    wake();
    const fire = () => {
      const clip = clips.get(BANG), wait = (due - performance.now()) / 1000;
      if (off || !on || !clip?.length || !context || wait < -0.12) return;          // zu spät geladen: lieber stumm als neben dem Feuer
      if (context.state !== 'running') { context.resume().then(fire, () => {}); return; }        // erst wenn die Uhr des Tons läuft, stimmt die Rechnung
      // gleich nach dem ersten Klick weiss der Browser noch nicht, wie weit die Lautsprecher nachhinken (gemessen: 60 bis 80 ms): so lange es geht, nachfragen
      if (!context.outputLatency && wait > 0.13) { setTimeout(fire, 20); return; }
      source = context.createBufferSource();
      const volume = context.createGain(), place = context.createStereoPanner?.();
      source.buffer = clip.buffer;
      source.playbackRate.value = BANG_PITCH[who] * (black ? 0.94 : 1);
      // was man hört, hinkt der Uhr des Tons etwas nach (Lautsprecher, Kopfhörer am Funk): um so viel früher losschicken
      const at = Math.max(context.currentTime, context.currentTime + wait - Math.min(0.2, context.outputLatency || context.baseLatency || 0));
      const loud = (solo ? BANG_SOLO : BANG_ROW * BANG_LOUD[who] * (black ? 0.75 : 1)) * (performance.now() < quietUntil ? 0.4 : 1) * (place ? Math.SQRT2 : 1);
      volume.gain.setValueAtTime(loud, at);
      if (solo) { volume.gain.setValueAtTime(loud, at + 0.3); volume.gain.linearRampToValueAtTime(0, at + 1); }
      if (place) { place.pan.value = (col - 3.5) * 0.1; source.connect(volume).connect(place).connect(context.destination); } else source.connect(volume).connect(context.destination);
      source.start(at, clip.start);
      if (solo) source.stop(at + 1.02);
      ends = Math.max(ends, due + (solo ? 1000 : clip.length * 1000));
    };
    if (clips.has(BANG)) fire(); else load().then(fire);
  } catch (error) { console.warn('Klang:', error); }
  return cancel;
}

// Leiser Klang zum Leuchten (glow.js): erst nach den anderen Klängen, nicht vor dem ersten Klick in die Seite (der Browser holte
// ihn sonst nach) und höchstens alle vier Sekunden, wer schnell weiterklickt, hört ihn nicht jedes Mal. still(): leuchtet es noch?
export function glowSound(still) {
  if (navigator.userActivation?.hasBeenActive === false) return;
  setTimeout(() => { if (still() && performance.now() - (lastTime.glow ?? -GLOW_GAP_MS) >= GLOW_GAP_MS) sfx('glow'); }, Math.max(0, ends - performance.now()) + 60);
}

// Klänge eines sichtbaren Zugs: gibt die Funktion für onCue des Bretts zurück. Das Pixel-Brett meldet Schritte beim
// Losgehen, Treffer und Verwandlung genau im Augenblick; was unterwegs noch nicht klang, kommt beim Aufsetzen ('land',
// nur einmal). after: danach, zum Beispiel für den Klang bei Schach. move: Zug von chess.js
export function moveCues(move, after = () => {}) {
  const heard = {};
  // ein Turm zerbröckelt gleich nach dem Schlag, ein hölzerner fällt nur um
  const strike = (name, wait = 0) => { heard.hit = true; if (BAYERN && move.piece === 'p') shot(wait / 1000, { color: move.color, solo: true }); else sfx(name); if (move.captured === 'r' && !WOOD) setTimeout(() => sfx('crumble'), 120 + wait); };
  return (name, info) => {
    if (name === 'aim') { strike(info.sound, Math.max(0, info.wait)); return; }        // ein Böllerschuss: kurz vorher bestellt, damit er mit dem Feuer kommt
    if (name === 'spark') return;
    if (name === 'hit' || name === 'land') settle();
    if (name === 'hit') { if (!heard.hit) strike(info.sound); return; }
    if (name !== 'land') { heard[name] = true; sfx(name); return; }
    if (heard.land) return;
    heard.land = true;
    if (/[kq]/.test(move.flags)) sfx('castle');
    else if (move.promotion) { if (!heard.promote) sfx('promote'); }
    else if (move.captured) { if (!heard.hit) strike('capture'); }
    else sfx('move');
    after();
  };
}

// Zurück und Vor sind sonst still. Schiesst dabei im bayrischen Aussehen ein Bauer, gehört der Knall aber zum Feuer. Zurück kommen
// cue und land wie bei einem Zug; wer weiterblättert, bevor es zündet, hört auch keinen Knall
export function shotCues(color) {
  if (!BAYERN) return { cue: null, land: null };
  let cancel = null;
  return {
    cue: (name, info) => { if (name === 'aim') cancel = shot(Math.max(0, info.wait) / 1000, { color, solo: true }); else if (name === 'spark') cancel = null; },
    land: () => cancel?.(),
  };
}

// ---------- Musik zum Tanz ----------
// Ein längeres Stück (dance.js), erst beim Drücken geladen. Zurück kommt { time(), stop() } oder null (Ton aus, kein Ton
// möglich, Datei fehlt): Dann tanzen die Figuren stumm. time(): Sekunden seit dem ersten Schlag, so wie man ihn hört
// (vorher negativ), und null, sobald nichts mehr läuft. Der Ton-Schalter beendet das Stück sofort.
let tune = null;              // was gerade läuft: { source, volume }
const fetching = new Map();   // Datei → Versprechen, solange sie lädt
const WAKE_MS = 400;          // länger wartet der Tanz nicht darauf, dass der Browser den Ton freigibt

function stopMusic() {
  if (!tune) return;
  const { source, volume } = tune;
  tune = null;
  // kurz ausblenden, damit nichts knackt
  try { volume.gain.setTargetAtTime(0, context.currentTime, 0.012); source.stop(context.currentTime + 0.07); } catch { /* schon zu Ende */ }
}

// schon beim Niederdrücken des Knopfs laden: Bis zum Loslassen ist das Stück meist da
export function readyMusic(file) {
  if (!on || clips.has(file)) return Promise.resolve();
  if (!fetching.has(file)) fetching.set(file, loadClip(file).finally(() => fetching.delete(file)));
  return fetching.get(file);
}

export async function music(file, gain) {
  stopMusic();
  if (!on || typeof AudioContext === 'undefined') return null;
  try {
    wake();
    await readyMusic(file);
    if (context.state !== 'running') await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, WAKE_MS))]);
    const clip = clips.get(file);
    if (!on || context.state !== 'running' || !clip?.length) return null;
    stopMusic();
    const source = context.createBufferSource(), volume = context.createGain(), mine = { source, volume };
    source.buffer = clip.buffer;
    volume.gain.value = clip.gain * gain;
    source.connect(volume).connect(context.destination);
    // Was man hört, hinkt der Uhr des Tons etwas nach (Lautsprecher, Kopfhörer am Funk). Wie viel, weiss der Browser erst,
    // wenn Ton fliesst – beim allerersten Klick auf der Seite also noch nicht. Darum bei jedem Blick auf die Uhr neu
    // fragen; springt sie dabei, hält der Tanz den Takt selbst (dance.js beatKeeper)
    const at = context.currentTime + 0.08, late = () => Math.min(0.25, context.outputLatency || context.baseLatency || 0);
    source.start(at, clip.start, clip.length);
    source.onended = () => { if (tune === mine) tune = null; };
    tune = mine;
    return { time: () => (tune === mine && context.state === 'running' ? context.currentTime - at - late() : null), stop: () => { if (tune === mine) stopMusic(); } };
  } catch (error) { console.warn('Musik:', error.message); return null; }
}

export function sfx(name) {
  try {
    const sound = SOUNDS[name];
    if (!on || !sound || document.hidden) return;
    const now = performance.now();
    if (now - (lastTime[name] ?? -1000) < 70) return;
    lastTime[name] = now;
    const choices = sound.files.filter((file) => file !== lastFile[name] || sound.files.length === 1);
    const file = choices[Math.floor(Math.random() * choices.length)];
    lastFile[name] = file;
    wake();
    if (clips.has(file)) start(name, file);
    else load().then(() => { if (on && performance.now() - now < LATE_MS) start(name, file); });
  } catch (error) { console.warn('Klang:', error); }
}

export function initSound(button) {
  try { on = localStorage.getItem(STORE) !== '0'; } catch { /* ohne Speicher: an */ }
  const show = () => {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', t('Ton'));
    button.title = on ? t('Ton ist an – anklicken zum Ausschalten') : t('Ton ist aus – anklicken zum Einschalten');
    button.innerHTML = `<span aria-hidden="true">♪</span><span class="theme-word"> ${on ? t('An') : t('Aus')}</span>`;
  };
  button.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(STORE, on ? '1' : '0'); } catch { /* gilt dann nur bis zum Neuladen */ }
    show();
    if (on) { load(); sfx('click'); } else { stopMusic(); if (context) context.suspend().catch(() => {}); }
  });
  show();
  // Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck, beim Tippen mit dem Finger erst beim Loslassen
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, wake, { capture: true });
  if (on) (window.requestIdleCallback || ((run) => setTimeout(run, 800)))(() => load());
}
