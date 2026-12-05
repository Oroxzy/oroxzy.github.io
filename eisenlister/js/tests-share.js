// Tests Teilen per Link: Projekt hin und zurück, offene Liste, kaputte und fremde Links, Grössen
import { encodeShare, decodeShare, shareLink, isShareHash, LINK_PREFIX, LINK_WARN } from './share.js';
import { createModel, createListe, createPosition, sanitizeModel } from './model.js';
import { serializeModel } from './files.js';
import { exampleModel } from './example.js';
import { deflateRaw, utf8 } from './zip.js';

const b64url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fails = async (hash, pattern) => {
  try { await decodeShare(hash); return false; } catch (error) { return pattern.test(error.message); }
};

export async function testGroups() {
  const checks = [];

  // Beispiel mit Revision: hin und zurück gleich, Link kurz
  const ex = exampleModel({ today: '05.12.2026' });
  ex.projekt.objekt = 'Überbauung «Sonnenhalde» – Haus A/B';
  const link = await shareLink(ex, 'https://oroxzy.github.io/eisenlister/?v=1#alt', {});
  const back = await decodeShare(link.url.slice(link.url.indexOf('#')));
  checks.push({ ok: link.url.startsWith(`https://oroxzy.github.io/eisenlister/#${LINK_PREFIX}`), text: 'Link: Seite ohne Abfrage und alten #-Teil, dann #e1.' });
  checks.push({ ok: serializeModel(back.model) === serializeModel(ex) && back.offen === 0, text: 'Beispielliste hin und zurück unverändert (mit Revision, Umlauten und «»)' });
  checks.push({ ok: link.length < 3000 && !link.warn && !link.tooLong, text: `Beispielliste (15 Positionen): Link ${link.length} Zeichen` });
  checks.push({ ok: /^[A-Za-z0-9_.-]+$/.test(link.url.split('#')[1]), text: 'Link nur aus Zeichen, die Mail- und Chatprogramme nicht umschreiben (base64url)' });

  // offene Liste
  const two = createModel();
  two.projekt.listen.push(createListe({ listeNr: 'B-2', art: 'matten' }));
  const h2 = await encodeShare(two, { offen: 1 });
  const h9 = await encodeShare(two, { offen: 9 });
  checks.push({ ok: (await decodeShare(`#${h2}`)).offen === 1 && (await decodeShare(h9)).offen === 0, text: 'offene Liste kommt mit (ungültiger Index → erste Liste)' });

  // grosses Projekt: Warnung ab 8000 Zeichen
  const big = createModel();
  for (let i = 0; i < 400; i++) {
    big.projekt.listen[0].positionen.push(createPosition({ pos: i + 1, stk: 2 + (i % 17), ds: [8, 10, 12, 14, 16][i % 5], form: { vorlage: null, params: null, schenkel: [{ L: 1000 + i * 37, A: 90 }, { L: 300 + (i * 53) % 900, A: 0 }] }, bemerkung: `Achse ${i % 23}` }));
  }
  const bl = await shareLink(big, 'https://x.ch/e/');
  checks.push({ ok: bl.warn && !bl.tooLong && bl.length > LINK_WARN, text: `400 Positionen: ${bl.length} Zeichen → Hinweis «langer Link»` });

  // kaputte und fremde Links
  const cut = link.url.split('#')[1].slice(0, -40);
  checks.push({ ok: await fails(cut, /unvollständig/), text: 'abgeschnittener Link: Meldung «unvollständig oder beschädigt»' });
  checks.push({ ok: await fails('e1.ab cd', /unvollständig/) && await fails('e1.', /unvollständig/), text: 'Leerzeichen oder leerer Inhalt: Meldung statt Absturz' });
  const foreign = LINK_PREFIX + b64url(await deflateRaw(utf8(JSON.stringify({ format: 'fachwerker', model: {} }))));
  checks.push({ ok: await fails(foreign, /keine Eisenliste/) && await fails('m=abc', /keine Eisenliste/), text: 'fremder Inhalt oder anderer #-Teil: «keine Eisenliste»' });
  const bomb = LINK_PREFIX + b64url(await deflateRaw(utf8(`{"format":"eisenlister","projekt":{},"x":"${' '.repeat(9 * 1024 * 1024)}"}`)));
  checks.push({ ok: bomb.length < 40000 && await fails(bomb, /zu gross/), text: `Link, der riesig aufgeht (${bomb.length} Zeichen → 9 MB): abgelehnt` });
  const hostile = LINK_PREFIX + b64url(await deflateRaw(utf8(JSON.stringify({ format: 'eisenlister', v: 1, projekt: { objekt: '<img src=x onerror=alert(1)>', listen: [{ positionen: [{ pos: 'x', stk: -5, ds: 999, form: { schenkel: [{ L: 1e12, A: 'z' }] } }] }] } }))));
  const h = await decodeShare(hostile);
  checks.push({ ok: JSON.stringify(h.model) === JSON.stringify(sanitizeModel(h.model)) && h.model.projekt.listen[0].positionen.length <= 1, text: 'Inhalt des Links läuft durch sanitizeModel wie eine Datei' });

  checks.push({ ok: isShareHash('#e1.abc') && isShareHash('e1.x') && !isShareHash('#m=abc') && !isShareHash(''), text: 'isShareHash erkennt nur #e1.' });
  return [{ title: 'Teilen per Link', checks }];
}
