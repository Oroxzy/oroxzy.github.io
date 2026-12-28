// Info-Feld zur Eröffnung: ein Knopf in der Seitenspalte mit dem Namen der Eröffnung, die auf dem Brett steht. Erst ein Klick
// öffnet das Feld (was ist gemeint, woher kommt es, worauf achten) und erzählt es mit der gewählten Stimme; von selbst geht nichts
// auf und wird nichts gesagt. Texte: opening-info.js. Gestaltung: css/opening.css.
//   Knopf   zeigt die zuletzt erkannte Eröffnung. Er leuchtet (glow.js), bis zwei weitere Züge gespielt sind: nie bei „leise“
//           und nie bei einer, die man schon einmal geöffnet hat (chessie-openings-seen)
//   Feld    liegt über den Tafeln darunter, am Handy hoch als Blatt am unteren Rand: Das Brett rückt nie
//   Neue Eröffnung bei offenem Feld: Es bleibt, wie es ist; unten steht eine Zeile mit „Dazu wechseln“
//   Brett   zeigt mit, was gesagt wird (opening-stage.js); ohne Stimme zeigt es dasselbe im Tempo von Magnus
// OpeningField ist der Ablauf ohne DOM (getestet in tests-opening.js), mountField setzt ihn auf die Seite
import { t, tr } from './lang.js';
import { OPENING_INFO } from './opening-info.js';
import { germanName } from './openings.js';

export const SEEN = 'chessie-openings-seen';     // deutsche Namen der Eröffnungen, deren Feld schon einmal offen war
export const GLOW_PLIES = 2;                     // so viele Züge lang leuchtet der Knopf
export const PARTS = ['was', 'woher', 'tipp'];
const GAP = 0.35;                                // Sekunden zwischen zwei Abschnitten

// Eintrag zum Namen aus openings.js oder null: { name, was, woher, tipp, leise }
export const infoOf = (name) => (OPENING_INFO[name] ? { name, ...OPENING_INFO[name] } : null);

export class OpeningField {
  // voiced(): spricht eine Stimme? who(): ihr Name; said(name): Text der Namensansage; speak(text, pause): Versprechen, true = zu
  // Ende gesprochen (voice.js recite); ready(texte): lädt die Aufnahmen; hush(): bricht ab, was läuft; store: localStorage oder null;
  // stage: die Vorführung auf dem Brett (OpeningStage) oder null; draw(view): zeichnet; onChange(): Leuchten neu bestimmen
  constructor({ voiced = () => false, who = () => '', said = (name) => name, speak = async () => false, ready = () => {}, hush = () => {}, store = null, stage = null, draw = () => {}, onChange = () => {} } = {}) {
    Object.assign(this, { voiced, who, said, speak, ready, hush, store, stage, draw, onChange });
    this.current = null;      // Eröffnung auf dem Brett
    this.since = 0;           // seit welchem Zug der Knopf sie zeigt
    this.late = '';           // Name der Eröffnung, die der Knopf erst seit dem Schliessen des Feldes zeigt
    this.ply = 0;             // gezeigter Zug
    this.shown = null;        // Eröffnung im offenen Feld
    this.state = '';          // 'telling', 'done' oder '' (still)
    this.part = '';           // was gerade gesprochen wird: 'name', 'was', 'woher', 'tipp'
    this.aloud = false;       // spricht bei dieser Erzählung die Stimme, oder zeigt nur das Brett?
    this.run = 0;             // jede neue Erzählung macht die vorige ungültig
    this.seen = new Set();
    try { for (const name of JSON.parse(store?.getItem(SEEN) || '[]')) this.seen.add(name); } catch { /* kaputt oder ohne Speicher: nur bis zum Neuladen */ }
  }

  get open() { return Boolean(this.shown); }
  get telling() { return this.state === 'telling'; }
  get wantsGlow() { return !this.open && Boolean(this.current) && !this.current.leise && !this.seen.has(germanName(this.current.name)) && this.ply - this.since < GLOW_PLIES; }
  // wofür der Knopf leuchtet: Bleibt es gleich, leuchtet ein benutzter Knopf nicht noch einmal
  get glowKey() { return this.current ? `${this.current.name}|${this.since}` : ''; }

  // Stand des Bretts. entry: infoOf() der zuletzt erkannten Eröffnung oder null; reached: mit welchem Zug sie erreicht war;
  // ply: gezeigter Zug. Ohne Eröffnung und beim Zurückgehen schliesst das Feld
  update(entry, reached = 0, ply = 0) {
    const back = ply < this.ply;
    if (entry?.name !== this.late) { this.late = ''; this.since = reached; }
    this.current = entry || null;
    this.ply = ply;
    if (this.open && (!entry || back)) this.close(); else this.paint();
  }

  // was Knopf und Feld zeigen
  view() {
    const entry = this.shown || this.current, voiced = this.telling ? this.aloud : this.voiced();
    if (!entry) return null;
    return {
      name: entry.name,
      ask: this.open ? t('Feld schliessen') : this.seen.has(germanName(entry.name)) ? t('Nochmals ansehen') : t('Was ist das?'),
      open: this.open,
      texts: this.open ? PARTS.map((id) => entry[id]) : [],
      newer: this.open && this.current && this.current.name !== entry.name ? this.current.name : '',
      part: this.telling ? this.part : '',
      // ohne Stimme zeigt es nur das Brett vor; ohne beides bleibt der Text: keine Zeile, kein Knopf
      voiced,
      status: !voiced ? (this.telling ? t('Das Brett zeigt es vor') : '') : this.telling ? tr`${this.who()} erzählt …` : this.state === 'done' ? t('Fertig erzählt') : '',
      button: !this.open || !(voiced || this.stage) ? '' : this.telling ? 'stop' : 'again',
    };
  }

  paint() { this.draw(this.view()); }

  toggle() { if (this.open) this.close(); else this.show(); }

  // Feld öffnen (oder zur neuen Eröffnung wechseln) und erzählen
  show() {
    if (!this.current) return;
    this.shown = this.current;
    if (!this.seen.has(germanName(this.shown.name))) {
      this.seen.add(germanName(this.shown.name));
      try { this.store?.setItem(SEEN, JSON.stringify([...this.seen])); } catch { /* gilt dann nur bis zum Neuladen */ }
    }
    this.tell();
    this.onChange();
  }

  close() {
    if (!this.open) return;
    this.stop();
    // der Knopf zeigt eine neuere erst jetzt: Sie leuchtet ab jetzt
    if (this.current && this.current.name !== this.shown.name) { this.late = this.current.name; this.since = this.ply; }
    this.shown = null;
    this.paint();
    this.onChange();
  }

  // erst der Name, dann die drei Abschnitte, jeder für sich: So steht fest, welcher gerade gesprochen wird. Bleibt ein Stück
  // still (kein Netz) oder bricht etwas anderes die Stimme ab, ist die Erzählung zu Ende und nur der Text bleibt
  async tell() {
    const mine = ++this.run, entry = this.shown;
    if (!entry) return;
    const { stage } = this, voiced = this.voiced(), ids = ['name', ...PARTS], texts = [this.said(entry.name), ...PARTS.map((id) => entry[id])];
    if (voiced) { this.hush(); this.ready(texts); }
    stage?.begin(entry.name);
    if (!voiced && !stage?.on) { this.rest(''); return; }
    this.state = 'telling';
    this.aloud = voiced;
    for (let i = 0; i < ids.length; i++) {
      this.part = ids[i];
      this.paint();
      stage?.part(ids[i]);
      const begins = (clock) => { if (stage && mine === this.run) stage.clock = clock; };
      const whole = await (voiced ? this.speak(texts[i], i ? GAP : 0.1, begins) : stage.pace(ids[i], begins));
      if (mine !== this.run) return;
      if (!whole) { stage?.end(); this.rest(''); return; }
      // was auf dem Brett noch zieht, kommt zu Ende, bevor es weitergeht
      if (stage?.on) await stage.settled();
      if (mine !== this.run) return;
      // ohne Stimme ist mit einem Klick aufs Brett alles zu Ende
      if (!voiced && !stage.on) { this.rest(''); return; }
    }
    if (stage?.on) await stage.finish();
    if (mine === this.run) this.rest('done');
  }

  rest(state) { this.state = state; this.part = ''; this.paint(); }

  // sofort still (quiet(), eine andere Ansage, der Knopf „Stimme stoppen“); das Feld bleibt offen
  stop() {
    if (!this.telling) return;
    this.run++;
    this.hush();
    this.stage?.end();
    this.rest('');
  }

  // andere Stimme gewählt oder stumm geschaltet
  voiceChanged() { if (this.telling) this.stop(); else this.paint(); }
}

// ---------- auf der Seite ----------
// Elemente aus index.html (#openSlot …); board(): das Brett, für den Platz des Blatts. Ergebnis: place() nach einer Änderung der
// Fenstergrösse, knob für das Leuchten
export function mountField(field, { board }) {
  const $ = (id) => document.getElementById(id);
  const slot = $('openSlot'), knob = $('openKnob'), box = $('openField'), body = $('fieldBody'), head = $('fieldHead');
  const parts = { name: head, was: $('partWas'), woher: $('partWoher'), tipp: $('partTipp') };
  const sheetOpen = () => box.matches(':popover-open');
  const zoom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1;
  // Stehen die Tafeln unter dem Brett (Handy und Tablet hoch), kommt das Feld als Blatt von unten
  const below = () => knob.getBoundingClientRect().left < board().getBoundingClientRect().right - 2 && typeof box.showPopover === 'function';

  // das Brett samt Rahmen (dort stehen a–h)
  const frame = () => { const wrap = board().closest('.board-wrap'); return (wrap.querySelector('.board-rim') || wrap).getBoundingClientRect(); };

  // Platz: neben dem Brett bis knapp über den unteren Fensterrand; reicht das unter dem Knopf nicht, liegt das Feld auch über
  // ihm. Als Blatt bis knapp unter das Brett (mindestens 26 % der Höhe: Tablet hochkant). Längen in CSS sind durch den Zoom zu teilen
  function fit() {
    if (box.hidden) return;
    const high = innerHeight, z = zoom();
    if (sheetOpen()) {
      box.style.top = '';
      box.style.setProperty('--sheet-max', `${Math.round(Math.min(high * 0.7, Math.max(high * 0.26, high - frame().bottom - 6)) / z)}px`);
    } else {
      const under = knob.getBoundingClientRect().bottom + 8, from = high - under - 14 < 260 ? Math.max(8, Math.min(under, high - 434)) : under;
      box.style.top = from === under ? '' : `${Math.round((from - slot.getBoundingClientRect().top) / z)}px`;
      box.style.setProperty('--field-max', `${Math.round(Math.max(200, high - from - 14) / z)}px`);
    }
    // lässt sich der Text rollen, ist er auch mit der Tastatur erreichbar
    if (body.scrollHeight > body.clientHeight + 1) { body.tabIndex = 0; body.setAttribute('role', 'group'); body.setAttribute('aria-label', t('Text zur Eröffnung')); }
    else { body.removeAttribute('tabindex'); body.removeAttribute('role'); body.removeAttribute('aria-label'); }
  }

  // Das Brett zeigt mit: Beim Öffnen rollt die Seite es samt Rahmen ins Bild, beim Blatt in die oberen 70 % (den Rest nimmt das
  // Blatt). Steht die Kopfzeile fest, beginnt das Bild unter ihr; rollt sie mit, ist sie dann ohnehin weg
  function reveal() {
    const { top, bottom } = frame(), over = bottom - (below() ? innerHeight * 0.7 - 6 : innerHeight);
    const bar = document.querySelector('.topbar'), lid = bar && getComputedStyle(bar).position === 'sticky' ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    if (top < lid) scrollBy(0, top - lid);
    else if (over > 0) scrollBy(0, Math.min(top - lid, over));
  }

  function place() {
    if (box.hidden) return;
    const sheet = below();
    if (sheet && !sheetOpen()) { box.setAttribute('popover', 'manual'); box.showPopover(); }
    if (!sheet && sheetOpen()) unsheet();
    fit();
  }
  function unsheet() {
    if (sheetOpen()) box.hidePopover();
    box.removeAttribute('popover');
  }

  let last = '';
  field.draw = (view) => {
    slot.hidden = !view;
    if (!view) { unsheet(); box.hidden = true; last = ''; return; }
    $('knobName').textContent = view.name;
    $('knobAsk').textContent = view.ask;
    knob.setAttribute('aria-expanded', String(view.open));
    if (!view.open) { unsheet(); box.hidden = true; last = ''; return; }
    $('fieldName').textContent = view.name;
    PARTS.forEach((id, i) => { parts[id].querySelector('p').textContent = view.texts[i]; });
    $('fieldNewer').hidden = !view.newer;
    $('newerName').textContent = view.newer;
    $('fieldFoot').hidden = !view.button;
    $('tellState').classList.toggle('is-telling', Boolean(view.part));
    $('tellWords').textContent = view.status;
    const stop = view.button === 'stop', [halt, again] = view.voiced ? [t('Stimme stoppen'), t('Nochmals hören')] : [t('Anhalten'), t('Nochmals zeigen')];
    $('tellIcon').textContent = stop ? '■' : '▶';
    $('tellLabel').textContent = $('tellButton').title = stop ? halt : again;
    for (const [id, element] of Object.entries(parts)) element.classList.toggle('now', id === view.part);
    box.hidden = false;
    if (last !== view.name) { last = view.name; body.scrollTop = 0; reveal(); }
    place();
    // der Abschnitt, der gesprochen wird, bleibt im Bild
    const now = parts[view.part];
    if (now && now !== head && (now.offsetTop < body.scrollTop || now.offsetTop + now.offsetHeight > body.scrollTop + body.clientHeight)) body.scrollTop = Math.max(0, now.offsetTop - 6);
  };

  const close = (focus) => { field.close(); if (focus && !slot.hidden) knob.focus({ preventScroll: true }); };
  knob.addEventListener('click', () => field.toggle());
  $('fieldClose').addEventListener('click', () => close(true));
  $('tellButton').addEventListener('click', () => { if (field.telling) field.stop(); else field.tell(); });
  $('newerButton').addEventListener('click', () => field.show());
  window.addEventListener('resize', place);
  field.paint();
  return { knob, slot, place, close };
}
