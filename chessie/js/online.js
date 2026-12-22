// Partie gegen ein Gegenüber über einen Link (#partie-…). Der Spielraum (worker/, ein Cloudflare-Dienst) hält die
// Partie, prüft jeden Zug mit room-rules.js und schickt beiden nach jeder Änderung den ganzen Stand. Hier: die Verbindung
// halten und nach einem Abbruch neu aufbauen (Handy schläft, WLAN wechselt).
import { ALPHABET, CODE } from './room-rules.js';

const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || '');
// Adresse des Dienstes: im Netz der hochgeladene (wrangler deploy in worker/), lokal der von „wrangler dev“ (worker/,
// Port 8787). Mit ?spielraum=netz spricht auch die lokale Seite mit dem Dienst im Netz (zum Prüfen nach dem Hochladen)
const DEPLOYED = 'wss://chessie-spielraum.staticulator-foto-worker.workers.dev';
const NET = /[?&]spielraum=netz\b/.test(globalThis.location?.search || '');
export const SERVER = LOCAL && !NET ? 'ws://127.0.0.1:8787' : DEPLOYED;
const PING_MS = 25000;        // Lebenszeichen, damit Netze die ruhige Verbindung nicht kappen
const RETRY_MAX_MS = 15000;

const random = (length, alphabet) => [...crypto.getRandomValues(new Uint8Array(length))].map((n) => alphabet[n % alphabet.length]).join('');
export const newCode = () => random(8, ALPHABET);
export const newToken = () => random(24, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789');
export const linkOf = (code) => `${location.origin}${location.pathname}#partie-${code}`;
export const codeIn = (hash) => { const code = /^#partie-(.+)$/.exec(hash)?.[1]; return code && CODE.test(code) ? code : null; };

// status: off (keine Partie), connecting, open, lost (getrennt, versucht es wieder), full (schon zwei Spieler),
// gone (Raum abgelaufen). onState(stand) bei jeder Nachricht des Raums, onChange() bei jedem Wechsel von status
export class Online {
  constructor({ onState, onChange }) {
    Object.assign(this, { onState, onChange, room: null, status: 'off', last: null, ws: null, tries: 0 });
    // zurück im Tab oder wieder im Netz: sofort neu verbinden statt auf den nächsten Versuch zu warten
    const now = () => { if (this.room && this.status === 'lost') { clearTimeout(this.timer); this.connect(); } };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) now(); });
    window.addEventListener('online', now);
  }

  get ready() { return this.status === 'open' && Boolean(this.last); }

  set(status) { if (this.status !== status) { this.status = status; this.onChange(); } }

  // room: { code, token, color? }; color nur beim Anlegen, als Wunsch
  open(room) {
    this.stop();
    this.room = room;
    this.tries = 0;
    this.connect();
  }

  connect() {
    const { code, token, color } = this.room;
    const ws = new WebSocket(`${SERVER}/raum/${code}?token=${token}${color ? `&color=${color}` : ''}`);
    this.ws = ws;
    this.set('connecting');
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.tries = 0;
      clearInterval(this.ping);
      this.ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('ping'); }, PING_MS);
    };
    ws.onmessage = (event) => {
      if (this.ws !== ws || event.data === 'pong') return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.t === 'full') { this.set('full'); return; }
      if (message.t !== 'state') return;
      this.last = message;
      this.set('open');
      this.onState(message);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      clearInterval(this.ping);
      if (event.code === 4001 || this.status === 'full') { this.set('full'); return; }
      if (event.code === 4002) { this.set('gone'); return; }
      this.set('lost');
      this.timer = setTimeout(() => this.connect(), Math.min(RETRY_MAX_MS, 1000 * 2 ** this.tries++));
    };
  }

  send(message) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  move(uci, n) { return this.send({ t: 'move', uci, n }); }
  resign() { return this.send({ t: 'resign' }); }

  stop() {
    clearTimeout(this.timer);
    clearInterval(this.ping);
    const ws = this.ws;
    Object.assign(this, { ws: null, room: null, last: null });
    if (ws) { try { ws.close(1000); } catch { /* schon zu */ } }
    this.set('off');
  }
}
