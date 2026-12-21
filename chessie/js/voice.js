// Die Stimme: spielt fertige Aufnahmen (erzeugt mit tools/stimme.ps1); wer spricht, kann man wählen (voices.js). Welche
// Datei zu welchem Satz gehört, steht im manifest.json der Stimme unter dem Text, wie er auf dem Bildschirm steht. Gibt
// es zu einem Text keine Aufnahme, bleibt es still. Nach aussen:
//   initVoice(knopf, listen)   Knopf „Stimme an/aus“ und Auswahllisten (Victoria, Oswald, Stimme aus)
//   say(text | [texte], pause) liest vor und bricht ab, was vorher lief; pause = Sekunden, in denen zuerst ein Klang
//   ausklingen darf; follow(…) ebenso, aber erst nach dem, was gerade läuft; prepare([texte]) lädt im Voraus;
//   hush() ist sofort still, windDown() lässt nur den laufenden Satz ausreden; speaking(), isOn()
import { measure, soften } from './sound.js';
import { VOICES } from './voices.js';

const STORE = 'chessie-voice';         // '0' = stumm
const SPEAKER = 'chessie-speaker';     // id der gewählten Stimme
const LOUDNESS = 0.08;        // Ziel: mittlerer Effektivwert jedes Satzes
const GAP = 0.18;             // Pause zwischen zwei Sätzen in Sekunden
const SEAM = 0.1;             // kürzer nach einem Satzanfang („Der beste Zug ist:“), so in der Hörprobe abgenommen
const REST = 0.35;            // zwischen zwei Ansagen
const KEEP = 80;              // so viele entschlüsselte Aufnahmen bleiben im Speicher (je rund 0,5 MB)

let on = true;
let voice = VOICES[0];        // wer spricht
let context = null;
const indexes = new Map();    // Stimme → Versprechen auf { text: datei }
let turn = 0;                 // jede neue Ansage macht die vorige ungültig
let playing = [];             // [{ source, at, end, lead, text }], der Reihe nach: läuft oder ist eingeplant; lead: folgt auf einen Satzanfang
let queue = Promise.resolve(); // Ansagen, die noch laden
let until = 0;                // wann die letzte geplante Ansage endet (Zeit des AudioContext)
const clips = new Map();      // Pfad der Datei → Versprechen auf { buffer, start, length, parts }

// Die Stimmen werden innerhalb einer Aufnahme gern lauter. Darum bekommt jeder Satz (Stück zwischen zwei Pausen) seine eigene
// Verstärkung. Ergebnis: [{ from, to, gain }] in Sekunden. Rein, ohne DOM: getestet in tests-core.js
export function levels(samples, rate, target = LOUDNESS) {
  const size = Math.round(rate / 20), parts = [];            // Stücke von 50 ms
  let part = null, silent = 0;
  for (let i = 0; i * size < samples.length; i++) {
    let sum = 0, peak = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) { sum += samples[j] * samples[j]; peak = Math.max(peak, Math.abs(samples[j])); }
    const power = sum / (end - i * size);
    if (power < 0.008 * 0.008) { if (++silent >= 5) part = null; continue; }
    silent = 0;
    if (!part) parts.push(part = { from: (i * size) / rate, to: 0, power: 0, count: 0, peak: 0 });
    part.to = end / rate;
    part.power += power;
    part.count++;
    part.peak = Math.max(part.peak, peak);
  }
  let before = Infinity;
  return parts.map(({ from, to, power, count, peak }) => {
    // nie übersteuern; kurze Stücke (eine Zahl, ein Hauch) höchstens wenig lauter als das Stück davor
    const gain = Math.min(target / Math.sqrt(power / count), 0.95 / peak, 6, to - from < 0.5 ? before * 1.3 : 6);
    before = gain;
    return { from, to, gain };
  });
}

function index() {
  if (!indexes.has(voice)) indexes.set(voice, fetch(`${voice.folder}manifest.json`).then((r) => (r.ok ? r.json() : {})).then((m) => m.texts || {}).catch(() => ({})));
  return indexes.get(voice);
}

function clip(file) {
  if (!clips.has(file)) {
    clips.set(file, (async () => {
      const response = await fetch(file);
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer());
      const samples = buffer.getChannelData(0);
      return { buffer, ...measure(samples, buffer.sampleRate), parts: levels(samples, buffer.sampleRate) };
    })().catch((error) => { clips.delete(file); console.warn('Stimme fehlt:', error.message); return null; }));
  }
  const found = clips.get(file);
  clips.delete(file);
  clips.set(file, found);                                    // zuletzt gebraucht steht hinten
  if (clips.size > KEEP) clips.delete(clips.keys().next().value);
  return found;
}

// [{ text, file }]; file (mit Ordner der Stimme) fehlt, wenn es keine Aufnahme gibt
async function wanted(texts) {
  const { folder } = voice, known = await index();
  return [texts].flat().filter(Boolean).map((text) => ({ text, file: known[text] && folder + known[text] }));
}

function wake() {
  if (!on || typeof AudioContext === 'undefined') return;
  context ??= new AudioContext({ latencyHint: 'playback' });
  if (context.state === 'suspended') context.resume().catch(() => {});
}

// Darf schon Ton laufen? Vor dem ersten Klick in die Seite erlaubt das der Browser meist nicht; dann bleibt resume offen
export async function soundAllowed() {
  wake();
  if (!context) return false;
  await Promise.race([context.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 400))]);
  return context.state === 'running';
}

export function hush() {
  turn++;
  for (const { source } of playing) { try { source.stop(); } catch { /* schon zu Ende */ } }
  if (playing.length) soften(0);
  playing = [];
  queue = Promise.resolve();
  until = 0;
}

export function windDown() {
  turn++;
  queue = Promise.resolve();
  const now = context?.currentTime ?? 0;
  // was zu einem angefangenen Satz gehört („Der beste Zug ist:“ und der Zug), kommt noch
  let open = false;
  playing = playing.filter(({ source, at, lead, text }) => {
    const stays = open || at <= now + (lead ? SEAM : 0);
    open = stays && text.endsWith(':');
    if (!stays) { try { source.stop(); } catch { /* schon zu Ende */ } }
    return stays;
  });
  until = Math.max(0, ...playing.map(({ end }) => end));
}

export const isOn = () => on;
export const speaking = () => Boolean(context && until > context.currentTime);

// erfüllt, sobald alles gesprochen ist, was bis jetzt angestossen wurde (auch was im selben Durchlauf gleich noch kommt);
// ohne Stimme sofort. Läuft der Ton nicht (noch kein Klick in die Seite), wartet es nicht. Höchstens 60 s
export async function spoken() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const end = performance.now() + 60000;
  for (let waiting = queue; ; waiting = queue) { await waiting; if (waiting === queue) break; }
  while (speaking() && context.state === 'running' && performance.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(250, (until - context.currentTime) * 1000 + 30)));
    await queue;
  }
}

// die gewählte Stimme stellt sich vor
export const greet = () => say(voice.hello, 0.15);

export function say(texts, pause) {
  hush();
  return follow(texts, pause);
}

export function follow(texts, pause = 0.05) {
  if (!on || document.hidden) return queue;
  const mine = turn, since = performance.now();
  // sofort laden, aber der Reihe nach einplanen
  const clips = wanted(texts).then((list) => Promise.all(list.map(async ({ text, file }) => ({ text, ...(file ? await clip(file) : null) }))));
  queue = queue.then(() => schedule(clips, pause, mine, since));
  return queue;
}

async function schedule(clips, pause, mine, since) {
  try {
    const list = await clips;
    // fehlt ein Stück, bleibt die ganze Ansage weg: „Der beste Zug ist:“ ohne den Zug wäre Unsinn
    if (mine !== turn || !list.length || list.some((c) => !c.length)) return;
    wake();
    if (!context) return;
    // das Laden zählt zur Pause
    let at = Math.max(context.currentTime + Math.max(0.05, pause - (performance.now() - since) / 1000), until && until + REST);
    let lead = false;
    for (const { text, buffer, start, length, parts } of list) {
      const source = context.createBufferSource(), volume = context.createGain();
      source.buffer = buffer;
      volume.gain.value = parts[0]?.gain ?? 1;
      volume.gain.setValueAtTime(volume.gain.value, at);
      // in der Pause vor dem nächsten Satz auf dessen Verstärkung übergehen
      parts.slice(1).forEach(({ from, gain }, i) => {
        volume.gain.setValueAtTime(parts[i].gain, at + Math.max(parts[i].to, from - 0.12) - start);
        volume.gain.linearRampToValueAtTime(gain, at + from - start);
      });
      source.connect(volume).connect(context.destination);
      source.start(at, start, length);
      playing.push({ source, at, end: at + length, lead, text });
      lead = text.endsWith(':');
      source.onended = () => { playing = playing.filter((other) => other.source !== source); };
      until = at + length;
      at = until + (text.endsWith(':') ? SEAM : GAP);
    }
    if (context.state === 'running') soften((until - context.currentTime) * 1000);
  } catch (error) { console.warn('Stimme:', error); }
}

export async function prepare(texts) {
  if (!on) return;
  for (const { file } of await wanted(texts)) if (file) clip(file);
}

// button schaltet stumm, in lists wählt man, wer spricht (oder niemand). Beides erscheint nur, wenn es überhaupt
// Aufnahmen gibt. onChange(an). Ergebnis: ob es Aufnahmen gibt
export async function initVoice(button, lists, onChange = () => {}) {
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* gilt dann nur bis zum Neuladen */ } };
  try {
    on = localStorage.getItem(STORE) !== '0';
    voice = VOICES.find(({ id }) => id === localStorage.getItem(SPEAKER)) || VOICES[0];
  } catch { /* ohne Speicher: an, mit der ersten Stimme */ }
  for (const list of lists) list.append(...VOICES.map(({ id, label }) => new Option(label, id)), new Option('Stimme aus', ''));
  const show = () => {
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? `${voice.name} spricht. Klick schaltet die Stimme stumm.` : `Die Stimme ist stumm. Klick schaltet ${voice.name} ein.`;
    for (const list of lists) list.value = on ? voice.id : '';
    onChange(on);
  };
  const turnOn = (value) => {
    on = value;
    keep(STORE, on ? '1' : '0');
    if (!on) hush();
    show();
  };
  button.addEventListener('click', () => turnOn(!on));
  for (const list of lists) {
    list.addEventListener('change', () => {
      const chosen = VOICES.find(({ id }) => id === list.value);
      if (!chosen) { turnOn(false); return; }
      voice = chosen;
      keep(SPEAKER, voice.id);
      turnOn(true);
      say(voice.hello, 0.15);
    });
  }
  // Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck; bis dahin wartet die Ansage
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, wake, { capture: true });
  show();
  const any = Object.keys(await index()).length > 0;
  for (const control of [button, ...lists]) control.hidden = !any;
  return any;
}
