// Excel-Export von Eisenlister Web: Liste → Werte für die Vorlage (templateData), Vorlage füllen, Bilder rendern.
// Vorlage: die gewählte aus dem Profil, sonst die Standardvorlage web/vorlagen/eisenliste.xlsx.
import { readZip, writeZip } from './zip.js';
import { fillTemplate, templateProblem } from './xlsx-template.js';
import { summarize, positionFigures, kgPerM, DIAMETERS, summarizeAccessories, rollText } from './rebar-core.js';
import { compactSvg, formText } from './sketch.js';
import { sshvFigure } from './figure.js';
import { revisionState, revisionSummary } from './revision.js';

export const DEFAULT_TEMPLATE_URL = 'vorlagen/eisenliste.xlsx';
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

// Formbild für Excel: ohne weissen Schein hinter den Masszahlen (paint-order kennt nicht jedes Programm)
export function excelSvg(p) {
  return compactSvg(p.form.schenkel, p.ds, p.rolle, { width: 420, height: 150, fontSize: 17 })
    .replace(/ stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/g, '');
}

export function templateData(model, profile = {}) {
  const proj = model.projekt;
  const l = proj.listen[0];
  const s = summarize(l);
  const verf = String(proj.verfasser || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const rest = verf.slice(1).join(', ');
  const header = {
    TITLE: 'Betonstahlliste',
    DATUM: l.datum, DATE: l.datum,
    PROJEKT: proj.objekt, PROJECT: proj.objekt, BAUOBJEKT: proj.objekt, OBJEKT: proj.objekt, ADRESSE: proj.adresse,
    PLAN: l.planNr, PLAN_NR: l.planNr, LISTE_NR: l.listeNr || l.planNr, LIST_NR: l.listeNr || l.planNr,
    BAUTEIL: l.bauteil, BEARBEITER: l.gez, EDITOR: l.gez, GEZ: l.gez, INGENIEUR: l.gez,
    GEPR: l.gepr, GEPRUEFT: l.gepr, REV: l.rev,
    VERFASSER: verf.join(', '), VERFASSER_1: verf[0] || '', VERFASSER_REST: rest,
    KONTAKT: rest, CONTACT: rest, TELEFON_FAX: rest, TELEFON: rest, FAX: '',
    UNTERNEHMER: String(proj.unternehmer || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(', '),
    LIEFERTERMIN: l.liefertermin, BEMERKUNG_LISTE: l.bemerkung,
    SORTE: l.sorte, STAHL: `STAHL ${l.sorte}`,
    ANZ_POS: s.anzahl,
    TOTAL_M: s.totalM, TOTAL_KG: s.totalKg,
    TOTAL_M_FIX: s.totalFixM, TOTAL_KG_FIX: s.totalFixKg, TOTAL_M_BEARB: s.totalBearbM, TOTAL_KG_BEARB: s.totalBearbKg,
    TOTAL_FIX_TEXT: `${s.totalFixM.toFixed(2)} m / ${s.totalFixKg.toFixed(2)} kg`,
    TOTAL_BEARB_TEXT: `${s.totalBearbM.toFixed(2)} m / ${s.totalBearbKg.toFixed(2)} kg`,
  };
  const all = new Set([...DIAMETERS, ...s.fix.map((r) => r.ds), ...s.bearb.map((r) => r.ds)]);
  for (const ds of all) {
    const f = s.fix.find((r) => r.ds === ds);
    const b = s.bearb.find((r) => r.ds === ds);
    header[`FIX_M_${ds}`] = f ? f.m : null;
    header[`FIX_KG_${ds}`] = f ? f.kg : null;
    header[`BEARB_M_${ds}`] = b ? b.m : null;
    header[`BEARB_KG_${ds}`] = b ? b.kg : null;
    header[`KGM_${ds}`] = kgPerM(ds);
  }
  // Revisionen: letzte Revision im Kopf, alle als Text und als Schleife {{#REVISION}}; je Position die letzte Änderung
  const rs = revisionState(l);
  const lastRev = rs.perRev[rs.perRev.length - 1] || null;
  header.REV_TEXT = lastRev ? lastRev.text : '';
  header.REV_DATUM = lastRev ? lastRev.datum : '';
  header.REV_AENDERUNG = lastRev ? revisionSummary(lastRev) : '';
  header.REVISIONEN = rs.perRev.map((r) => [r.index, r.datum, r.text, `(${revisionSummary(r)})`].filter(Boolean).join(' ')).join('; ');
  const revisions = rs.perRev.map((r) => ({ REV_INDEX: r.index, REV_DATUM: r.datum, REV_TEXT: r.text, REV_GEZ: r.gez, REV_AENDERUNG: revisionSummary(r) }));
  const rows = l.positionen.map((p) => {
    const f = positionFigures(p);
    const fig = sshvFigure(p);
    return {
      POS: p.pos, STK: p.stk, DIA: p.ds, SORTE: l.sorte,
      LEN_M: r2(f.lengthM), TOT_M: r2(f.totalM), KG: r2(f.kgTotal),
      FORM: formText(p.form.schenkel), ROLLE: rollText(p) || (positionFigures(p).bends ? 'd3' : ''),
      SSHV: fig.nr === 'Fix' ? '' : (fig.nr || ''), BG: fig.bg,
      BEMERKUNG: p.bemerkung, KOMMENTAR: p.bemerkung, NOTE: p.bemerkung,
      POS_REV: rs.marks.get(p.id) || '',
      REV_MARK: rs.marks.get(p.id) ? `rev. ${rs.marks.get(p.id)}${p.bemerkung ? ' · ' : ''}` : '',
      IMG: { svg: excelSvg(p), name: `Pos. ${p.pos}` },
    };
  });
  const dk = summarizeAccessories(l.zubehoer).map((z) => ({
    DK_KURZ: z.isDk ? 'DK' : (z.art === 'Stützbügel' ? 'StB' : ''),
    DK_ART: z.art,
    DK_STK: z.stk || null,
    DK_BUNDE: z.isDk ? z.bunde : null,
    DK_HOEHE_CM: z.hoehe ? z.hoehe / 10 : null,
    DK_LAENGE_M: z.laengeM,
    DK_FUSS: z.art === 'DK mit Fuss' ? 'mit Fuss' : z.art === 'DK ohne Fuss' ? 'ohne Fuss' : '',
    DK_BEM: z.bemerkung,
  }));
  return {
    header,
    loops: { ROW: rows, DK: dk, REVISION: revisions },
    images: { LOGO: profile && profile.logo ? { dataUrl: profile.logo, name: 'Logo', pad: 3 } : null },
    legacy: { fix: new Map(s.fix.map((r) => [r.ds, r])), bearb: new Map(s.bearb.map((r) => [r.ds, r])) },
  };
}

// Bild → PNG im Browser (Canvas, doppelte Auflösung), eingepasst in maxW × maxH Pixel
export async function rasterizeInBrowser(img, maxW, maxH) {
  let svg = img.svg || null;
  let src = img.dataUrl;
  if (svg) src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  else if (/^data:image\/svg\+xml;base64,/.test(src)) svg = decodeURIComponent(escape(atob(src.split(',')[1])));
  const el = new Image();
  el.src = src;
  await el.decode();
  const natW = el.naturalWidth || 420;
  const natH = el.naturalHeight || 150;
  const k = Math.min(maxW / natW, maxH / natH);
  const w = Math.max(1, Math.round(natW * k));
  const h = Math.max(1, Math.round(natH * k));
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const g = canvas.getContext('2d');
  g.drawImage(el, 0, 0, w * 2, h * 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return { png: new Uint8Array(await blob.arrayBuffer()), svg, w, h };
}

const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function templateBytes(profile) {
  const chosen = profile && profile.vorlagen ? profile.vorlagen.find((v) => v.id === profile.standardVorlage) : null;
  if (chosen) return { bytes: fromBase64(chosen.data), name: chosen.name };
  const response = await fetch(DEFAULT_TEMPLATE_URL);
  if (!response.ok) throw new Error('Standardvorlage nicht gefunden.');
  return { bytes: new Uint8Array(await response.arrayBuffer()), name: 'Standardvorlage' };
}

// Liste als .xlsx-Bytes; notes: Hinweise (z. B. unbekannte Platzhalter)
export async function buildXlsx(model, profile, bytes, rasterize) {
  const files = await readZip(bytes);
  const problem = templateProblem(files);
  if (problem) throw new Error(problem);
  const result = await fillTemplate(files, templateData(model, profile), { rasterize });
  const notes = result.unknown.length ? [`Unbekannte Platzhalter entfernt: ${result.unknown.map((n) => `{{${n}}}`).join(', ')}`] : [];
  if (result.missingDs.length) {
    const text = result.missingDs.map((x) => `Ø ${x.ds} ${x.kind === 'fix' ? 'Fix-/Lagerlänge' : 'bearbeitet'}`).join(', ');
    notes.push(`Im Zusammenzug der Vorlage fehlt eine Zeile für ${text} – dort fehlen Länge und Gewicht (die Totale stimmen).`);
  }
  notes.push(...result.notes);
  return { bytes: await writeZip(result.files), notes };
}

export async function exportXlsx(model, profile) {
  const tpl = await templateBytes(profile);
  return buildXlsx(model, profile, tpl.bytes, rasterizeInBrowser);
}

// beim Hochladen einer eigenen Vorlage: null = gut, sonst Meldung
export async function checkTemplate(bytes) {
  try {
    return templateProblem(await readZip(bytes));
  } catch (error) {
    return error && error.message ? error.message : 'Die Datei ist keine Excel-Vorlage.';
  }
}
