// Die Stimme: spielt fertige Aufnahmen (erzeugt mit tools/stimme.ps1); wer spricht, kann man wählen (voices.js). Welche
// Datei zu welchem Satz gehört, steht im manifest.json der Stimme unter dem Text, wie er auf dem Bildschirm steht. Lange
// Sätze sind in Teilen aufgenommen: „a.mp3 0.5 b.mp3“ heisst a, eine halbe Sekunde Pause, b. Gibt es zu einem Text keine
// Aufnahme, bleibt es still. Nach aussen:
//   initVoice(knopf, listen)   Knopf „Stimme an/aus“ und Auswahllisten (Magnus, Anna, Stimme aus)
//   say(text | [texte], pause) liest vor und bricht ab, was vorher lief; pause = Sekunden, in denen zuerst ein Klang
//   ausklingen darf; follow(…) ebenso, aber erst nach dem, was gerade läuft; prepare([texte]) lädt im Voraus;
//   hush() ist sofort still, windDown() lässt nur den laufenden Satz ausreden; speaking(), isOn();
//   recite(text, pause) spricht ein Stück für sich und meldet, ob es zu Ende kam (Erzählung zur Eröffnung)
import { measure, soften } from './sound.js';
import { VOICES } from './voices.js';
import { isEnglish, t, tr } from './lang.js';

const STORE = 'chessie-voice';         // '0' = stumm
const SPEAKER = isEnglish() ? 'chessie-speaker-en' : 'chessie-speaker';     // id der gewählten Stimme, je Sprache
const LOUDNESS = 0.08;        // Ziel: mittlerer Effektivwert jedes Satzes
const GAP = 0.18;             // Pause zwischen zwei Sätzen in Sekunden
const SEAM = 0.1;             // kürzer nach einem Satzanfang („Der beste Zug ist:“), so in der Hörprobe abgenommen
const REST = 0.35;            // zwischen zwei Ansagen
const KEEP = 80;              // so viele entschlüsselte Aufnahmen bleiben im Speicher (je rund 0,5 MB)

let on = VOICES.length > 0;   // ohne Stimmen (Englisch, solange nichts aufgenommen ist) bleibt es still
let voice = VOICES[0];        // wer spricht
let context = null;
const indexes = new Map();    // Stimme → Versprechen auf { text: datei }
const renewals = new Map();   // Stimme → { until, done }: wann das Verzeichnis zuletzt neu geholt wurde
let turn = 0;                 // jede neue Ansage macht die vorige ungültig
let playing = [];             // [{ source, at, end, lead, text }], der Reihe nach: läuft oder ist eingeplant; lead: folgt auf einen Satzanfang
let queue = Promise.resolve(); // Ansagen, die noch laden
let until = 0;                // wann die letzte geplante Ansage endet (Zeit des AudioContext)
let cuts = 0;                 // zählt jedes hush(): Was davor begann, ist abgebrochen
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

// Teile eines Satzes zu einem Stück: Stille abschneiden (ein Hauch davor und danach bleibt), jeden Teil gleich laut stellen,
// weich ein- und ausblenden, dazwischen die Pausen (Sekunden). Darum bleibt Victoria sanft: In einem Zug gesprochen fiel sie
// nach der ersten Pause aus dem Ton. Rein, ohne DOM: getestet in tests-core.js
export function joined(sounds, pauses, rate, target = LOUDNESS) {
  const size = Math.round(rate / 50), before = Math.round(rate * 0.04), after = Math.round(rate * 0.08), fade = Math.round(rate * 0.015);
  let length = 0;
  const pieces = sounds.map((samples, n) => {
    const power = [];                                        // Stücke von 20 ms
    let peak = 0;
    for (let i = 0; i + size <= samples.length; i += size) {
      let sum = 0;
      for (let j = i; j < i + size; j++) { sum += samples[j] * samples[j]; peak = Math.max(peak, Math.abs(samples[j])); }
      power.push(sum / size);
    }
    const top = Math.max(...power), loud = power.filter((p) => p > top * 0.01), heard = (p) => p > top * 0.0006;
    const from = power.findIndex(heard) * size, to = (power.findLastIndex(heard) + 1) * size;
    const piece = samples.slice(Math.max(0, from - before), Math.min(samples.length, to + after));
    const gain = Math.min(target / Math.sqrt(loud.reduce((a, b) => a + b, 0) / loud.length), 0.95 / peak);
    for (let i = 0; i < piece.length; i++) piece[i] *= gain * Math.min(1, i / fade, (piece.length - 1 - i) / fade);
    const at = length;
    length += piece.length + (n < sounds.length - 1 ? Math.max(0, Math.round(pauses[n] * rate) - before - after) : 0);
    return { piece, at };
  });
  const whole = new Float32Array(length);
  for (const { piece, at } of pieces) whole.set(piece, at);
  return whole;
}

// Verzeichnis einer Stimme oder null. no-cache: Der Browser fragt nach, ob es neu ist; sonst zeigte es nach einer neuen
// Fassung der Website noch bis zu 10 Minuten auf Aufnahmen, die es nicht mehr gibt
async function fetchIndex(of) {
  try {
    const response = await fetch(`${of.folder}manifest.json`, { cache: 'no-cache' });
    return response.ok ? (await response.json()).texts || {} : null;
  } catch { return null; }
}

function index(of = voice) {
  if (!indexes.has(of)) indexes.set(of, fetchIndex(of).then((texts) => texts || {}));
  return indexes.get(of);
}

// Fehlt eine Aufnahme, kennt eine lange offene Seite vielleicht nur das alte Verzeichnis: neu holen, höchstens einmal pro Minute
function renew(of) {
  if (!(performance.now() < renewals.get(of)?.until)) {
    renewals.set(of, { until: performance.now() + 60000, done: fetchIndex(of).then((texts) => { if (texts) indexes.set(of, Promise.resolve(texts)); }) });
  }
  return renewals.get(of).done;
}

let missing = () => {};       // eine Aufnahme lässt sich nicht laden (initVoice)

async function load(file) {
  let response = await fetch(file).catch(() => null);
  // ein kurzer Aussetzer soll keinen Satz verschlucken
  if (!response || response.status >= 500) { await new Promise((resolve) => setTimeout(resolve, 500)); response = await fetch(file); }
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer());
}

// file: Pfad der Aufnahme, bei Teilen „voice/de/a.mp3 0.5 b.mp3“
function clip(file) {
  if (!clips.has(file)) {
    clips.set(file, (async () => {
      const folder = file.slice(0, file.lastIndexOf('/') + 1), takes = file.slice(folder.length).split(' ');
      const buffers = await Promise.all(takes.filter((_, i) => i % 2 === 0).map((name) => load(folder + name)));
      if (buffers.length > 1) {
        const { sampleRate } = buffers[0], samples = joined(buffers.map((b) => b.getChannelData(0)), takes.filter((_, i) => i % 2).map(Number), sampleRate);
        const buffer = new AudioBuffer({ length: samples.length, sampleRate });
        buffer.copyToChannel(samples, 0);
        return { buffer, start: 0, length: buffer.duration, parts: [] };      // schon gleich laut
      }
      const [buffer] = buffers, samples = buffer.getChannelData(0);
      return { buffer, ...measure(samples, buffer.sampleRate), parts: levels(samples, buffer.sampleRate) };
    })().catch((error) => { clips.delete(file); console.warn('Stimme fehlt:', error.message); return null; }));
  }
  const found = clips.get(file);
  clips.delete(file);
  clips.set(file, found);                                    // zuletzt gebraucht steht hinten
  if (clips.size > KEEP) clips.delete(clips.keys().next().value);
  return found;
}

// Aufnahmen zu den Texten, der Reihe nach: { text, buffer, … }, oder nur { text }, wenn es keine gibt
function recordings(texts) {
  const of = voice, path = async (text) => { const name = (await index(of))[text]; return name && of.folder + name; };
  return Promise.all([texts].flat().filter(Boolean).map(async (text) => {
    const file = await path(text);
    let found = file ? await clip(file) : null;
    if (!found) {
      await renew(of);
      const other = await path(text);
      if (other && other !== file) found = await clip(other);
      if (!found && file && on) missing();
    }
    return { text, ...found };
  }));
}

// Auf dem iPhone heisst angehaltener Ton nach einem Tab-Wechsel oder gesperrtem Bildschirm nicht „suspended“, sondern „interrupted“
function wake() {
  if (!on || typeof AudioContext === 'undefined') return;
  context ??= new AudioContext({ latencyHint: 'playback' });
  if (context.state !== 'running') context.resume().catch(() => {});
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
  cuts++;
  for (const { source } of playing) { try { source.stop(); } catch { /* schon zu Ende */ } }
  if (playing.length) soften(0);
  playing = [];
  queue = Promise.resolve();
  until = 0;
}

// Der laufende Satz kommt noch zu Ende, alles Weitere fällt weg; soon: auch, was in so vielen Sekunden anfinge, bleibt
export function windDown(soon = 0) {
  turn++;
  queue = Promise.resolve();
  const now = context?.currentTime ?? 0;
  // was zu einem angefangenen Satz gehört („Der beste Zug ist:“ und der Zug), kommt noch
  let open = false;
  playing = playing.filter(({ source, at, lead, text }) => {
    const stays = open || at <= now + Math.max(lead ? SEAM : 0, soon);
    open = stays && text.endsWith(':');
    if (!stays) { try { source.stop(); } catch { /* schon zu Ende */ } }
    return stays;
  });
  until = Math.max(0, ...playing.map(({ end }) => end));
}

export const isOn = () => on;
export const voiceName = () => voice?.name || '';
export const voiceId = () => voice?.id || '';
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
export const greet = () => say(voice?.hello, 0.15);

export function say(texts, pause) {
  hush();
  return follow(texts, pause);
}

// late: Käme die Ansage so viele Sekunden später als gedacht, weil noch etwas anderes läuft, fällt sie weg (dropped)
export function follow(texts, pause = 0.05, late = Infinity, dropped = () => {}) {
  if (!on || document.hidden) return queue;
  const mine = turn, since = performance.now();
  // sofort laden, aber der Reihe nach einplanen
  const clips = recordings(texts);
  queue = queue.then(() => schedule(clips, pause, mine, since, late, dropped));
  return queue;
}

// Ein Stück für sich, nach dem, was gerade läuft: für die Erzählung zur Eröffnung (opening-field.js), die Abschnitt für Abschnitt
// spricht. Ergebnis: true, wenn es zu Ende gesprochen ist; false, wenn es still blieb (stumm, keine Aufnahme, kein Netz, Ton noch
// nicht erlaubt) oder abgebrochen wurde (hush). windDown() lässt ein laufendes Stück ausreden.
// begins(clock): sobald feststeht, wann es losgeht; clock() ist dann die Sekunde in der Aufnahme (davor kleiner als ihr Anfang)
export async function recite(text, pause = 0.05, begins = () => {}) {
  if (!on || document.hidden) return false;
  const mine = cuts, since = performance.now(), [found] = await recordings(text);
  if (mine !== cuts || !found?.length || !(await soundAllowed()) || mine !== cuts) return false;
  const at = Math.max(context.currentTime + Math.max(0.05, pause - (performance.now() - since) / 1000), until && until + REST);
  const source = plan(found, at, false);
  begins(() => context.currentTime - at + found.start);
  if (context.state === 'running') soften((until - context.currentTime) * 1000);
  return new Promise((resolve) => {
    source.onended = () => { playing = playing.filter((other) => other.source !== source); resolve(mine === cuts && context.currentTime > at + found.length - 0.1); };
  });
}

// eine Aufnahme ab dem Zeitpunkt at einplanen; lead: Sie folgt auf einen Satzanfang
function plan({ text, buffer, start, length, parts }, at, lead) {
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
  source.onended = () => { playing = playing.filter((other) => other.source !== source); };
  until = at + length;
  return source;
}

async function schedule(clips, pause, mine, since, late, dropped) {
  try {
    const list = await clips;
    // fehlt ein Stück, bleibt die ganze Ansage weg: „Der beste Zug ist:“ ohne den Zug wäre Unsinn
    if (mine !== turn || !list.length || list.some((c) => !c.length)) return;
    wake();
    if (!context) return;
    // das Laden zählt zur Pause
    let at = Math.max(context.currentTime + Math.max(0.05, pause - (performance.now() - since) / 1000), until && until + REST);
    if (at - context.currentTime + (performance.now() - since) / 1000 > pause + late) { dropped(); return; }
    let lead = false;
    for (const clip of list) {
      plan(clip, at, lead);
      lead = clip.text.endsWith(':');
      at = until + (lead ? SEAM : GAP);
    }
    if (context.state === 'running') soften((until - context.currentTime) * 1000);
  } catch (error) { console.warn('Stimme:', error); }
}

export async function prepare(texts) {
  if (!on) return;
  await recordings(texts);
}

// button schaltet stumm, in lists wählt man, wer spricht (oder niemand). Beides erscheint nur, wenn es überhaupt
// Aufnahmen gibt. onChange(an); onMissing() einmal, wenn sich eine Aufnahme nicht laden lässt. Ergebnis: ob es Aufnahmen gibt
export async function initVoice(button, lists, onChange = () => {}, onMissing = () => {}) {
  missing = () => { missing = () => {}; onMissing(); };
  if (!VOICES.length) { onChange(false); return false; }
  const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* gilt dann nur bis zum Neuladen */ } };
  try {
    on = localStorage.getItem(STORE) !== '0';
    voice = VOICES.find(({ id }) => id === localStorage.getItem(SPEAKER)) || VOICES[0];
  } catch { /* ohne Speicher: an, mit der ersten Stimme */ }
  for (const list of lists) list.append(...VOICES.map(({ id, label }) => new Option(label, id)), new Option(t('Stimme aus'), ''));
  const show = () => {
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? tr`${voice.name} spricht. Klick schaltet die Stimme stumm.` : tr`Die Stimme ist stumm. Klick schaltet ${voice.name} ein.`;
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
  // Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck; bis dahin wartet die Ansage. Beim Tippen mit dem
  // Finger zählt erst das Loslassen
  for (const type of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(type, wake, { capture: true });
  show();
  const any = Object.keys(await index()).length > 0;
  for (const control of [button, ...lists]) control.hidden = !any;
  return any;
}
