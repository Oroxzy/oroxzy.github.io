// Excel-Export von Eisenlister Web: Liste → Werte für die Vorlage (templateData bzw. mattenTemplateData), Vorlage
// füllen, Bilder rendern. Vorlage: die im Profil gewählte (je für Stab- und Mattenlisten), sonst die Standardvorlage
// web/vorlagen/eisenliste.xlsx bzw. web/vorlagen/mattenliste.xlsx.
import { readZip, writeZip, text as decode } from './zip.js';
import { fillTemplate, templateProblem, templateKinds } from './xlsx-template.js';
import { summarize, positionFigures, kgPerM, DIAMETERS, summarizeAccessories, rollText } from './rebar-core.js';
import { compactSvg, formText } from './sketch.js';
import { sshvFigure } from './figure.js';
import { revisionState, revisionSummary } from './revision.js';
import { summarizeMatten, matteFigures, biegeText, katalogById, mMass } from './matten.js';
import { matteSvg } from './matten-svg.js';
import { listeGehalt, gehaltFelder } from './gehalt.js';
import { datumCh } from './termin.js';

export const DEFAULT_TEMPLATE_URL = 'vorlagen/eisenliste.xlsx';
export const DEFAULT_MAT_TEMPLATE_URL = 'vorlagen/mattenliste.xlsx';
const r2 = (v) => (Math.sign(v) * Math.round(Math.abs(v) * 100 * (1 + 1e-12))) / 100; // wie fixed() im Druck: Zeilen und Totale gleich gerundet

// Formbild für Excel: ohne weissen Schein hinter den Masszahlen (paint-order kennt nicht jedes Programm)
export function excelSvg(p) {
  return compactSvg(p.form.schenkel, p.ds, p.rolle, { width: 420, height: 150, fontSize: 17 })
    .replace(/ stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/g, '');
}

// Kopf, Revisionen und Distanzkörbe: für Stab- und Mattenlisten gleich
function commonData(model, profile) {
  const proj = model.projekt;
  const l = proj.listen[0];
  const verf = String(proj.verfasser || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const rest = verf.slice(1).join(', ');
  const header = {
    DATUM: l.datum, DATE: l.datum,
    PROJEKT: proj.objekt, PROJECT: proj.objekt, BAUOBJEKT: proj.objekt, OBJEKT: proj.objekt, ADRESSE: proj.adresse,
    PLAN: l.planNr, PLAN_NR: l.planNr, LISTE_NR: l.listeNr, LIST_NR: l.listeNr, // leer bleibt leer (wie im Druck)
    BAUTEIL: l.bauteil, BEARBEITER: l.gez, EDITOR: l.gez, GEZ: l.gez, INGENIEUR: l.gez,
    GEPR: l.gepr, GEPRUEFT: l.gepr, REV: l.rev,
    VERFASSER: verf.join(', '), VERFASSER_1: verf[0] || '', VERFASSER_REST: rest,
    KONTAKT: rest, CONTACT: rest, TELEFON_FAX: rest, TELEFON: rest, FAX: '',
    UNTERNEHMER: String(proj.unternehmer || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(', '),
    LIEFERTERMIN: l.liefertermin, BEMERKUNG_LISTE: l.bemerkung,
    STATUS: l.status === 'abgegeben' ? 'Abgegeben' : 'In Arbeit', ABGEGEBEN_AM: datumCh(l.abgegebenAm),
    SORTE: l.sorte, STAHL: `STAHL ${l.sorte}`,
  };
  // Revisionen: letzte Revision im Kopf, alle als Text und als Schleife {{#REVISION}}; je Position die letzte Änderung
  const rs = revisionState(l);
  const lastRev = rs.perRev[rs.perRev.length - 1] || null;
  header.REV_TEXT = lastRev ? lastRev.text : '';
  header.REV_DATUM = lastRev ? lastRev.datum : '';
  header.REV_AENDERUNG = lastRev ? revisionSummary(lastRev) : '';
  header.REVISIONEN = rs.perRev.map((r) => { const sum = revisionSummary(r); return [r.index, r.datum, r.text, sum ? `(${sum})` : ''].filter(Boolean).join(' '); }).join('; ');
  const revisions = rs.perRev.map((r) => ({ REV_INDEX: r.index, REV_DATUM: r.datum, REV_TEXT: r.text, REV_GEZ: r.gez, REV_AENDERUNG: revisionSummary(r) }));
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
  const images = { LOGO: profile && profile.logo ? { dataUrl: profile.logo, name: 'Logo', pad: 3 } : null };
  return { l, header, marks: rs.marks, revisions, dk, images };
}
const revMark = (marks, id, bem) => (marks.get(id) ? `rev. ${marks.get(id)}${bem ? ' · ' : ''}` : '');

export function templateData(model, profile = {}) {
  const { l, header: common, marks, revisions, dk, images } = commonData(model, profile);
  const s = summarize(l);
  const header = {
    TITLE: 'Betonstahlliste',
    ...common,
    ANZ_POS: s.anzahl,
    TOTAL_M: s.totalM, TOTAL_KG: s.totalKg,
    TOTAL_M_FIX: s.totalFixM, TOTAL_KG_FIX: s.totalFixKg, TOTAL_M_BEARB: s.totalBearbM, TOTAL_KG_BEARB: s.totalBearbKg,
    TOTAL_FIX_TEXT: `${s.totalFixM.toFixed(2)} m / ${s.totalFixKg.toFixed(2)} kg`,
    TOTAL_BEARB_TEXT: `${s.totalBearbM.toFixed(2)} m / ${s.totalBearbKg.toFixed(2)} kg`,
    ...gehaltFelder(listeGehalt(l, s.totalKg)),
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
  const rows = l.positionen.map((p) => {
    const f = positionFigures(p);
    const fig = sshvFigure(p);
    return {
      POS: p.pos, STK: p.stk, DIA: p.ds, SORTE: l.sorte,
      LEN_M: r2(f.lengthM), TOT_M: r2(f.totalM), KG: r2(f.kgTotal),
      FORM: formText(p.form.schenkel), ROLLE: rollText(p) || (positionFigures(p).bends ? 'd3' : ''),
      SSHV: fig.nr === 'Fix' ? '' : (fig.nr || ''), BG: fig.bg,
      BEMERKUNG: p.bemerkung, KOMMENTAR: p.bemerkung, NOTE: p.bemerkung,
      POS_REV: marks.get(p.id) || '',
      REV_MARK: revMark(marks, p.id, p.bemerkung),
      IMG: { svg: excelSvg(p), name: `Pos. ${p.pos}` },
    };
  });
  return {
    header,
    // Mattenzeilen einer gemeinsamen Vorlage bleiben leer
    loops: { ROW: rows, DK: dk, REVISION: revisions, MATTE: [], MATTYP: [] },
    images,
    legacy: { fix: new Map(s.fix.map((r) => [r.ds, r])), bearb: new Map(s.bearb.map((r) => [r.ds, r])) },
  };
}

// ---------- Mattenliste ----------
// Skizze der Matte für Excel (wie im Druck: Format gestrichelt, Stäbe bzw. Zuschnitt), mit Grösse für das PNG
export function matteExcelSvg(m) {
  return matteSvg(m, { width: 300, height: 80, small: true, fixedSize: false }).replace('<svg ', '<svg width="300" height="80" ');
}

export function mattenTemplateData(model, profile = {}) {
  const { l, header: common, marks, revisions, dk, images } = commonData(model, profile);
  const s = summarizeMatten(l);
  const all = l.matten.map((m) => ({ m, f: matteFigures(m) }));
  const header = {
    TITLE: 'Mattenliste',
    ...common,
    ANZ_POS: s.anzahl,
    ANZ_MATTEN: all.reduce((a, x) => a + x.m.stk, 0),
    TOTAL_KG: s.totalKg, TOTAL_KG_LAGER: s.lagerKg, TOTAL_KG_LISTE: s.listeKg,
    TOTAL_M2: r2(all.reduce((a, x) => a + x.f.m2Total, 0)),
    LISTE_STK: s.liste.stk, LISTE_M2: s.liste.m2,
    ...gehaltFelder(listeGehalt(l, s.totalKg)),
  };
  const rows = all.map(({ m, f }) => {
    const liste = m.art === 'liste';
    const k = liste ? null : katalogById(m.katalog);
    const staebe = liste ? `Ø ${m.laengs.ds}/${m.laengs.e} längs\nØ ${m.quer.ds}/${m.quer.e} quer` : '';
    return {
      POS: m.pos, STK: m.stk,
      ART: liste ? 'Listenmatte' : (f.cut ? 'Lagermatte Zuschnitt' : 'Lagermatte'),
      TYP: (liste ? `Listenmatte\n${staebe}` : `${m.typ || 'Lagermatte'}${f.cut ? '\nZuschnitt' : ''}`) + (m.biegung ? `\n${biegeText(m.biegung, { kurz: true })}` : ''),
      BIEGUNG: biegeText(m.biegung),
      MATTENTYP: liste ? '' : m.typ,
      STAEBE: staebe,
      DS_L: liste ? m.laengs.ds : null, E_L: liste ? m.laengs.e : null, DS_Q: liste ? m.quer.ds : null, E_Q: liste ? m.quer.e : null,
      N_L: liste ? f.nL : null, N_Q: liste ? f.nQ : null,
      L_M: Math.round(m.L) / 1000, B_M: Math.round(m.B) / 1000, // auf den mm (1.255 m)
      FORMAT: liste ? '' : `${mMass(m.formatL)} × ${mMass(m.formatB)} m`,
      M2: r2(f.m2), M2_TOT: r2(f.m2Total),
      KG_STK: r2(f.kgStk), KG: r2(f.kgTotal),
      SORTE: k ? k.sorte : l.sorte,
      BEMERKUNG: m.bemerkung, KOMMENTAR: m.bemerkung, NOTE: m.bemerkung,
      POS_REV: marks.get(m.id) || '',
      REV_MARK: revMark(marks, m.id, m.bemerkung),
      IMG: { svg: matteExcelSvg(m), name: `Pos. ${m.pos}` },
    };
  });
  // Zusammenzug: je Lagermatten-Typ eine Zeile, Listenmatten zusammen in einer
  const types = s.lager.map((r) => ({ MT_TYP: r.typ, MT_STK: r.stk, MT_GANZ: r.ganz || null, MT_ZUSCHNITT: r.zuschnitt || null, MT_M2: r.m2, MT_KG: r.kg }));
  if (s.liste.stk) types.push({ MT_TYP: 'Listenmatten', MT_STK: s.liste.stk, MT_GANZ: null, MT_ZUSCHNITT: null, MT_M2: s.liste.m2, MT_KG: s.liste.kg });
  return {
    header,
    // Stabzeilen einer gemeinsamen Vorlage bleiben leer; kein Ø-Zusammenzug alter Vorlagen suchen
    loops: { MATTE: rows, MATTYP: types, DK: dk, REVISION: revisions, ROW: [] },
    images,
    legacy: false,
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

const isMat = (model) => model.projekt.listen[0].art === 'matten';

// Vorlage aus dem Profil (Stab- bzw. Mattenliste) oder die Standardvorlage
async function templateBytes(profile, mat) {
  const id = profile ? (mat ? profile.standardVorlageMatten : profile.standardVorlage) : null;
  const chosen = profile && profile.vorlagen ? profile.vorlagen.find((v) => v.id === id) : null;
  if (chosen) return { bytes: fromBase64(chosen.data), name: chosen.name };
  const response = await fetch(mat ? DEFAULT_MAT_TEMPLATE_URL : DEFAULT_TEMPLATE_URL);
  if (!response.ok) throw new Error('Standardvorlage nicht gefunden.');
  return { bytes: new Uint8Array(await response.arrayBuffer()), name: 'Standardvorlage' };
}

// Liste als .xlsx-Bytes; notes: Hinweise (z. B. unbekannte Platzhalter)
export async function buildXlsx(model, profile, bytes, rasterize) {
  const files = await readZip(bytes);
  const mat = isMat(model);
  const problem = templateProblem(files, mat ? 'matten' : 'stab');
  if (problem) throw new Error(problem);
  const result = await fillTemplate(files, mat ? mattenTemplateData(model, profile) : templateData(model, profile), { rasterize });
  const notes = result.unknown.length ? [`Unbekannte Platzhalter entfernt: ${result.unknown.map((n) => `{{${n}}}`).join(', ')}`] : [];
  if (result.missingDs.length) {
    const text = result.missingDs.map((x) => `Ø ${x.ds} ${x.kind === 'fix' ? 'Fix-/Lagerlänge' : 'bearbeitet'}`).join(', ');
    notes.push(`Im Zusammenzug der Vorlage fehlt eine Zeile für ${text} – dort fehlen Länge und Gewicht (die Totale stimmen).`);
  }
  notes.push(...result.notes);
  const lacking = missingFields(files, model);
  if (lacking.length) notes.push(`Die Vorlage hat keinen Platz für: ${lacking.join(', ')} – im Druck stehen sie, in dieser Excel-Datei nicht (Platzhalter siehe Selbsttest bzw. README).`);
  return { bytes: await writeZip(result.files), notes };
}

// Angaben der Liste, die in der Vorlage keinen Platzhalter haben (Unternehmer, Liefertermin, Bemerkung, Revisionen …)
function missingFields(files, model) {
  let all = '';
  for (const [path, data] of files) if (/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(path)) all += decode(data);
  const has = (re) => re.test(all);
  const p = model.projekt;
  const l = p.listen[0];
  // Kopfangaben (RL 4.2.1) und Distanzkörbe/Zubehör (Bestellmenge) gehören dazu (Gesamtprüfung 26.12.2026)
  return [
    p.verfasser && !has(/\{\{\s*(VERFASSER|VERFASSER_1)\s*\}\}/i) ? 'Projektverfasser' : '',
    p.objekt && !has(/\{\{\s*(PROJEKT|PROJECT|BAUOBJEKT|OBJEKT)\s*\}\}/i) ? 'Objekt' : '',
    l.bauteil && !has(/\{\{\s*BAUTEIL\s*\}\}/i) ? 'Bauteil' : '',
    l.planNr && !has(/\{\{\s*(PLAN|PLAN_NR)\s*\}\}/i) ? 'Plan-Nr.' : '',
    l.listeNr && !has(/\{\{\s*(LISTE_NR|LIST_NR)\s*\}\}/i) ? 'Listen-Nr.' : '',
    l.datum && !has(/\{\{\s*(DATUM|DATE)\s*\}\}/i) ? 'Datum' : '',
    l.gez && !has(/\{\{\s*(BEARBEITER|EDITOR|GEZ|INGENIEUR)\s*\}\}/i) ? 'gez.' : '',
    l.gepr && !has(/\{\{\s*(GEPR|GEPRUEFT)\s*\}\}/i) ? 'gepr.' : '',
    l.sorte && !has(/\{\{\s*(SORTE|STAHL)\s*\}\}/i) ? 'Stahlsorte' : '',
    p.unternehmer && !has(/\{\{\s*UNTERNEHMER\s*\}\}/i) ? 'Unternehmer' : '',
    p.adresse && !has(/\{\{\s*ADRESSE\s*\}\}/i) ? 'Adresse' : '',
    l.liefertermin && !has(/\{\{\s*LIEFERTERMIN\s*\}\}/i) ? 'Liefertermin' : '',
    l.bemerkung && !has(/\{\{\s*BEMERKUNG_LISTE\s*\}\}/i) ? 'Bemerkung zur Liste' : '',
    l.revisionen.length && !has(/\{\{\s*(#REVISION|REVISIONEN|REV_TEXT|REV_AENDERUNG)\s*\}\}/i) ? 'Revisionen' : '',
    l.beton && !has(/\{\{\s*(GEHALT|GEHALT_TEXT|BETON_M3)\s*\}\}/i) ? 'Bewehrungsgehalt' : '',
    summarizeAccessories(l.zubehoer).length && !has(/\{\{\s*#DK\s*\}\}/i) ? 'Distanzkörbe und Zubehör' : '',
  ].filter(Boolean);
}

export async function exportXlsx(model, profile) {
  const tpl = await templateBytes(profile, isMat(model));
  return buildXlsx(model, profile, tpl.bytes, rasterizeInBrowser);
}

// beim Hochladen einer eigenen Vorlage: { problem: null | Meldung, arten: ['stab', 'matten'] (wofür sie taugt) }
export async function checkTemplate(bytes) {
  try {
    const files = await readZip(bytes);
    const k = templateKinds(files);
    return { problem: templateProblem(files), arten: [k.stab ? 'stab' : '', k.matten ? 'matten' : ''].filter(Boolean) };
  } catch (error) {
    return { problem: error && error.message ? error.message : 'Die Datei ist keine Excel-Vorlage.', arten: [] };
  }
}
