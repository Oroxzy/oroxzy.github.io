// Tests: Jede Meldung hat einen deutschen und einen englischen Text (Kern, Planer, Ritterschnitt, Cremonaplan, Datei).
import { MESSAGES, messageText } from './messages.js';
import { setLanguage } from './i18n.js';

// Beispielwerte für alle Parameter, die in Meldungen vorkommen
const PARAMS = { count: 2, otherName: 'II', r: 2, k: 4, s: 4, missing: 1, extra: 1, nodes: ['2', '3'], bars: ['S1', 'S2'], version: 2, type: 'x', residual: 1e-6, condition: 1e-8, node: '3', bar: 'S1', name: 'S1' };

const GERMAN = /\b(der|die|das|und|nicht|Knoten|Stab|Stäbe|Lager|Last|Kraft|ist|mit|ohne|zu|wird|sind|kein|keine)\b|[äöüÄÖÜ]/;

export function testGroups() {
  const checks = [];
  for (const code of Object.keys(MESSAGES)) {
    setLanguage('de', { store: false });
    const de = messageText({ code, params: PARAMS });
    setLanguage('en', { store: false });
    const en = messageText({ code, params: PARAMS });
    setLanguage('de', { store: false });
    const ok = typeof de === 'string' && typeof en === 'string' && de.length > 3 && en.length > 3 && de !== en && !/undefined|NaN|\[object/.test(de + en);
    checks.push({ ok, text: `${code}: DE und EN vorhanden` });
    if (GERMAN.test(en.replace(/„[^“]*“|“[^”]*”/g, ''))) checks.push({ ok: false, text: `${code}: deutscher Rest im englischen Text: ${en}` });
  }
  checks.push({ ok: messageText({ code: 'gibtEsNicht' }) === 'gibtEsNicht', text: 'unbekannter Code bleibt als Code stehen' });
  return [{ title: 'Meldungen zweisprachig', checks }];
}
