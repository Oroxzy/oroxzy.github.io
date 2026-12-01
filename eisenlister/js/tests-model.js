// Tests Datenmodell: Erzeugen, Bereinigen, Erkennen
import { createModel, createPosition, sanitizeModel, looksLikeModel, renumber, nextPos, nextListeNr, LIMITS } from './model.js';

export function testGroups() {
  const checks = [];
  const m = createModel();
  checks.push({ ok: m.format === 'eisenlister' && m.v === 1 && m.projekt.listen.length === 1, text: 'neues Modell: ein Projekt mit einer Liste' });
  checks.push({ ok: m.projekt.listen[0].sorte === 'B500B' && /^\d\d\.\d\d\.\d{4}$/.test(m.projekt.listen[0].datum), text: 'Liste: B500B, Datum von heute' });
  checks.push({ ok: looksLikeModel(m) && !looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ projekt: {} }) && !looksLikeModel(null), text: 'looksLikeModel erkennt nur Eisenlister-Dateien' });

  const dirty = {
    format: 'eisenlister',
    projekt: {
      objekt: 'MFH <b>Test</b>',
      evil: 'x',
      listen: [{
        listeNr: 123,
        sorte: 'B500B',
        positionen: [
          { pos: '3', stk: '4', ds: '12', rolle: 'd9', form: { vorlage: 'L 90', params: { A: '500', 'x y': 3 }, schenkel: [{ L: '500.4', A: '90' }, { L: -5, A: 999 }] }, bemerkung: 7, extra: true },
          null,
        ],
        zubehoer: [{ art: '', hoehe: '200', stk: '70' }],
      }],
    },
  };
  const s = sanitizeModel(dirty);
  const p = s.projekt.listen[0].positionen[0];
  checks.push({ ok: s.projekt.objekt === 'MFH <b>Test</b>' && s.projekt.evil === undefined, text: 'unbekannte Felder fallen weg, Text bleibt Text (Escaping erst bei der Ausgabe)' });
  checks.push({ ok: s.projekt.listen[0].listeNr === '123', text: 'Zahl als Listen-Nr. wird Text' });
  checks.push({ ok: p.pos === 3 && p.stk === 4 && p.ds === 12 && p.rolle === 'd3' && p.bemerkung === '7' && p.extra === undefined, text: 'Position: Zahlen umgewandelt, unbekannte Rolle = d3' });
  checks.push({ ok: p.form.vorlage === null && p.form.params.A === 500 && p.form.params['x y'] === undefined, text: 'ungültiger Vorlagenname und Parameter fallen weg' });
  checks.push({ ok: p.form.schenkel[0].L === 500 && p.form.schenkel[0].A === 90 && p.form.schenkel[1].L === 0 && p.form.schenkel[1].A === 180, text: 'Schenkel: L gerundet und ≥ 0, Winkel auf ±180° begrenzt' });
  checks.push({ ok: s.projekt.listen[0].positionen.length === 2 && s.projekt.listen[0].positionen[1].pos === 2, text: 'leere Position wird zur Standardposition mit fortlaufender Nummer' });
  checks.push({ ok: s.projekt.listen[0].zubehoer[0].art === 'DK ohne Fuss' && s.projekt.listen[0].zubehoer[0].stk === 70, text: 'Zubehör ohne Art: DK ohne Fuss' });
  checks.push({ ok: sanitizeModel({}).projekt.listen.length === 1 && sanitizeModel('x').format === 'eisenlister', text: 'Unsinn ergibt ein leeres Modell' });
  const many = { projekt: { listen: [{ positionen: Array.from({ length: LIMITS.positionen + 5 }, () => ({})) }] } };
  checks.push({ ok: sanitizeModel(many).projekt.listen[0].positionen.length === LIMITS.positionen, text: `höchstens ${LIMITS.positionen} Positionen` });
  const long = sanitizeModel({ projekt: { objekt: 'x'.repeat(5000) } });
  checks.push({ ok: long.projekt.objekt.length === LIMITS.text, text: 'Text auf Höchstlänge gekürzt' });

  const liste = { positionen: [createPosition({ pos: 5 }), createPosition({ pos: 2 })] };
  checks.push({ ok: nextPos(liste) === 6 && nextPos({ positionen: [] }) === 1, text: 'nächste Positionsnummer = grösste + 1' });
  renumber(liste);
  checks.push({ ok: liste.positionen.map((x) => x.pos).join(',') === '1,2', text: 'neu nummerieren in der aktuellen Reihenfolge' });
  checks.push({ ok: createPosition().id !== createPosition().id, text: 'jede Position hat eine eigene id' });
  const tpl = sanitizeModel({ projekt: { listen: [{ positionen: [
    { form: { vorlage: 'winkel90', params: {}, schenkel: [{ L: 700, A: 90 }, { L: 300, A: 0 }] } },
    { form: { vorlage: 'winkel90', params: { A: 700, B: 300 }, schenkel: [{ L: 700, A: 45 }, { L: 300, A: 0 }] } },
  ] }] } }).projekt.listen[0].positionen;
  checks.push({ ok: tpl[0].form.vorlage === 'winkel90' && tpl[0].form.params.A === 700 && tpl[0].form.params.B === 300, text: 'Vorlage mit fehlenden Parametern: aus den Schenkeln vervollständigt' });
  checks.push({ ok: tpl[1].form.vorlage === null && tpl[1].form.params === null, text: 'Schenkel passen nicht zur Vorlage: freie Form' });
  const dup = sanitizeModel({ projekt: { listen: [{ positionen: [{ id: 'a' }, { id: 'a' }, { id: 'b' }] }] } }).projekt.listen[0].positionen;
  checks.push({ ok: new Set(dup.map((x) => x.id)).size === 3 && dup[0].id === 'a' && dup[2].id === 'b', text: 'doppelte Positions-ids werden neu vergeben' });
  const rr = sanitizeModel({ projekt: { listen: [{ positionen: [
    { rolle: 120, form: { schenkel: [{ L: 300, A: 90, R: 'd1' }, { L: 400, A: 90, R: 'quatsch' }, { L: 300, A: 0, R: 'd1' }] } },
    { rolle: 'd9', form: { schenkel: [{ L: 300, A: 90, R: '150' }, { L: 300, A: 0 }] } },
  ] }] } }).projekt.listen[0].positionen;
  checks.push({ ok: rr[0].rolle === 120 && rr[0].form.schenkel[0].R === 'd1' && !('R' in rr[0].form.schenkel[1]) && !('R' in rr[0].form.schenkel[2]), text: 'Rollen: eigener Ø bleibt, R an der Biegung bleibt, ungültiges R und R am letzten Schenkel fallen weg' });
  checks.push({ ok: rr[1].rolle === 'd3' && rr[1].form.schenkel[0].R === 150, text: 'unbekannte Rolle = d3; R «150» wird 150 mm' });
  checks.push({ ok: nextListeNr('B-001.1') === 'B-001.2' && nextListeNr('50127-101.9') === '50127-101.10' && nextListeNr('L07') === 'L08' && nextListeNr('Decke') === 'Decke.2' && nextListeNr('') === '', text: 'nächste Listen-Nr.: letzte Zahl +1 (führende Nullen bleiben), sonst «.2»' });
  const two = sanitizeModel({ projekt: { listen: [{ listeNr: 'A' }, { listeNr: 'B', positionen: [{ stk: 3 }] }] } });
  checks.push({ ok: two.projekt.listen.length === 2 && two.projekt.listen[1].positionen[0].stk === 3, text: 'Projekt mit zwei Listen bleibt beim Bereinigen erhalten' });
  return [{ title: 'Datenmodell', checks }];
}
