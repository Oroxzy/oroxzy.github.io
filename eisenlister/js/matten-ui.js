// Oberfläche der Mattenliste: Editor einer Matte, Skizze, Liste und Zusammenzug. app.js schaltet je nach
// liste.art zwischen Stabliste und Mattenliste um und reicht die gemeinsamen Funktionen herein (Ändern mit
// Rückgängig, Meldungen, Revisionsstand). Der Editor-Entwurf liegt nur hier (nicht im Verlauf); erst
// «Hinzufügen» / «Übernehmen» ändert die Liste.
import { escapeHtml as esc, fixed, parseNumber } from '../shared/format.js';
import { flash } from '../shared/flash.js';
import { MATTEN_KATALOG, MATTEN_DS, MATTEN_QUELLE, UE_MIN, katalogById, createMatte, withKatalog, sanitizeMatte, matteFigures, checkMatte, summarizeMatten, matteText, nextMattePos, istGanz, mMass,
  BIEGE_MAX, BIEGE_FORMEN, biegeForm, biegeSumme, mitBiegung, biegeText, biegeDs } from './matten.js';
import { matteSvg, mattenLage, matteZoomSvg, zoomRahmen, fitView, clampView, zoomUm, schiebeView, istGezoomt, randFang, biegeProfilSvg } from './matten-svg.js';
import { outlinePoints, rollDiameter } from './rebar-core.js';
import { listeGehalt, gehaltHtml } from './gehalt.js';
import { stkCheck, stkFieldText } from './inputs.js';
import { revMarkSvg, REV_MARK_PX } from './revision.js';
import { schnittPlan, schnittSvg, bildText, MAX_TEILE, SCHNITT_BILDSCHIRM } from './matten-schnitt.js';

const $ = (id) => document.getElementById(id);
const clone = (x) => JSON.parse(JSON.stringify(x));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cm = (mm) => { const v = Math.round(Number(mm) || 0) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const mText = mMass; // m mit 2 Stellen, mit Millimetern 3
// Ungültige Eingaben der übrigen Mattenfelder (draft.roh: Feld → { t: Text, b: überdeckter Wert }), wie im Stäbe-Editor:
// nach dem Neuzeichnen und Neuladen steht die Eingabe wieder rot mit Meldung da, statt still des letzten Zwischenstands
// («4000» → 400 cm), und «Hinzufügen» bleibt gesperrt (Gesamtprüfung 26.12.2026, E-2/G-5). Ändert sich der Wert auf
// anderem Weg (Katalog, Zuschnitt aus), gilt der Rohtext nicht mehr.
const MAT_ROH = ['L', 'B', 'formatL', 'formatB', 'kgFormat', 'e:laengs', 'e:quer', 'pos'];
const matRohBasis = (d, k) => (k.startsWith('e:') ? ((d[k.slice(2)] || {}).e ?? null) : (d[k] ?? null));
const matRoh = (d, k) => { const e = d && d.roh && d.roh[k]; return e && typeof e.t === 'string' && e.b === JSON.stringify(matRohBasis(d, k)) ? e.t : null; };
const matRohSetzen = (d, k, text) => { d.roh = { ...(d.roh && typeof d.roh === 'object' ? d.roh : {}), [k]: { t: String(text ?? '').slice(0, 40), b: JSON.stringify(matRohBasis(d, k)) } }; };
const matRohWeg = (d, k) => { if (!d.roh || !(k in d.roh)) return; const r = { ...d.roh }; delete r[k]; if (Object.keys(r).length) d.roh = r; else delete d.roh; };
const matRohAktiv = (d) => MAT_ROH.filter((k) => matRoh(d, k) !== null);
const MAT_ROH_TEXT = { L: 'Länge', B: 'Breite', formatL: 'Format Länge', formatB: 'Format Breite' };
function matRohMeldung(d, k) {
  const text = matRoh(d, k) ?? '';
  if (k === 'pos') return `Pos. «${text}»: eine ganze Zahl von 1 bis 99999 – leer lassen für die nächste Nummer.`;
  if (k === 'kgFormat') return text.trim() ? `Gewicht «${text}»: in kg über 0 bis 5000.` : 'Gewicht der ganzen Matte fehlt.';
  if (k.startsWith('e:')) return text.trim() ? `Abstand ${k === 'e:laengs' ? 'längs' : 'quer'} «${text}»: ganze mm von 20 bis 1000.` : 'Abstand fehlt.';
  return text.trim() ? `${MAT_ROH_TEXT[k]} «${text}»: in cm über 0 bis 2000.` : `${MAT_ROH_TEXT[k]} fehlt.`;
}
// eine ungültige Eingabe im Stk.-Feld (stkText) bzw. in den übrigen Feldern (roh) zählt als Änderung – nur dann angehängt
// (gleiche Vergleichsstände wie bisher)
const key = (d) => JSON.stringify([d.pos || null, d.stk, d.art, d.katalog, d.typ, d.L, d.B, d.formatL, d.formatB, d.kgFormat, d.laengs, d.quer, d.bemerkung || '', d.biegung || null, ...(typeof d.stkText === 'string' ? [d.stkText] : []), ...(matRohAktiv(d).length ? [matRohAktiv(d).map((k) => [k, matRoh(d, k)])] : [])]);

// «gebogen 50/500/50 · 135°, 135°» für die Typspalte: bricht zuerst nach «gebogen», die Masse (eigener Block) erst nach
// «/», wenn sie allein keine Zeile finden; «·» bleibt am Zeilenende (Ä2-7)
function bentHtml(text) {
  const m = /^(\S+) (\S+)(.*)$/.exec(text);
  if (!m) return esc(text);
  return `${esc(m[1])} <span class="mat-masse">${esc(m[2]).replace(/\//g, '/<wbr>')}</span>${esc(m[3]).replace(/ · /g, '&nbsp;· ')}`;
}

export function createMattenUi({ liste, changeModel, commit, toast, revState, newId, LIMITS, askChoice, draftChanged = () => {} }) {
  let draft = createMatte();
  let editingId = null;
  let cutOn = false; // «Zuschnitt» angehakt (auch solange das Mass noch dem Format entspricht)
  let base = key(draft);
  let ready = false;
  // erste Matte passend zur Stahlsorte der Liste (B500A: K-Matte, sonst HX-Matte B500B)
  const firstDraft = () => createMatte(withKatalog(createMatte(), liste().sorte === 'B500A' ? 'K188' : 'HX257.51'));

  const families = [...new Set(MATTEN_KATALOG.map((k) => k.familie))];
  const focused = (el) => document.activeElement === el;
  const setVal = (id, v) => { const el = $(id); if (!focused(el)) { el.value = v; el.classList.remove('invalid'); } };
  // Feld mit möglichem Rohtext (draft.roh): ungültige Eingabe rot mit Meldung, sonst der Wert (E-2)
  const setRoh = (id, k, v) => {
    const el = $(id);
    if (focused(el)) return;
    const t = rohOffen()[k] ? matRoh(draft, k) : null; // gesperrtes Feld: gültiger Wert (A2, Ä2-5)
    el.value = t ?? v;
    el.classList.toggle('invalid', t !== null);
    el.title = t !== null ? matRohMeldung(draft, k) : '';
  };

  function fresh(from = draft) {
    // nächste Matte: Art, Typ, Format und Stäbe bleiben stehen, Pos.-Nr., Bemerkung und eine ungültige Stk.-Eingabe
    // nicht (sonst stünde nach «Abbrechen» bei «Neue Matte» weiter rot «4x» da und «Hinzufügen» ginge nicht, Ä2-3)
    draft = { ...clone(from), id: null, pos: null, bemerkung: '' };
    delete draft.stkText;
    delete draft.roh;
    editingId = null;
    base = key(draft);
  }

  // Rohtext eines gerade gesperrten oder versteckten Feldes ist keine Änderung (Änderungsprüfung 3, Ä3-2: sonst fragte der
  // Editor bei sichtbar unverändertem Stand «Neue Matte zur Liste hinzufügen?» und warnte beim Speichern)
  const ohneVersteckt = (d) => {
    if (!d.roh) return d;
    const offen = rohOffen();
    const roh = Object.fromEntries(Object.entries(d.roh).filter(([k]) => offen[k]));
    const c = { ...d };
    if (Object.keys(roh).length) c.roh = roh; else delete c.roh;
    return c;
  };
  function dirty() {
    if (editingId) {
      const m = liste().matten.find((x) => x.id === editingId);
      return !m || typeof draft.stkText === 'string' || rohAktivOffen().length > 0 || key(sanitizeMatte(draft)) !== key(m);
    }
    // nach «Verwerfen» steht der versteckte Rohtext auch im Vergleichsstand: dann gilt der ganze Entwurf (Ä4-5)
    return key(ohneVersteckt(draft)) !== base && key(draft) !== base;
  }

  async function confirmDraft() {
    if (!ready || !dirty()) return true;
    const editing = Boolean(editingId) && liste().matten.some((x) => x.id === editingId);
    const choice = await askChoice({
      title: editing ? `Änderungen an Matte Pos. ${draft.pos} übernehmen?` : 'Neue Matte zur Liste hinzufügen?',
      text: editing ? 'Die Matte im Editor ist geändert, aber noch nicht übernommen.' : 'Im Editor steht eine Matte, die noch nicht in der Liste ist.',
      choices: [
        { value: 'apply', label: editing ? 'Übernehmen' : 'Hinzufügen', primary: true },
        { value: 'discard', label: 'Verwerfen' },
        { value: 'cancel', label: 'Abbrechen' },
      ],
    });
    if (choice === 'cancel') return false;
    if (choice === 'apply') return addOrUpdate(false) === true;
    const m = editing ? liste().matten.find((x) => x.id === editingId) : null; // «Verwerfen»: Stand der Liste
    if (m) draft = clone(m);
    base = key(draft);
    renderEditor();
    return true;
  }

  // leeres oder ungültiges Pflichtfeld im Editor (sichtbar und nicht gesperrt): sonst gälte still der alte Wert
  const REQUIRED = ['matStk', 'matL', 'matB', 'matFormatL', 'matFormatB', 'matKg', 'matEL', 'matEQ'];
  function badField() {
    const fields = [...$('matCard').querySelectorAll('input[type="text"]')].filter((el) => !el.disabled && el.offsetParent !== null);
    return fields.find((el) => el.classList.contains('invalid') || ((REQUIRED.includes(el.id) || el.dataset.leg) && !el.value.trim())) || null;
  }

  // ---------- Editor ----------
  // Rohtext zählt nur in Feldern, die man gerade bearbeiten kann: ein gesperrtes oder verstecktes Feld zeigt seinen gültigen
  // Wert und sperrt «Hinzufügen» nicht (Listenmatte → Länge leeren → Lagermatte; Änderungsprüfung 1, A2). Er bleibt aber im
  // Entwurf und steht wieder rot da, sobald das Feld wieder offen ist (Änderungsprüfung 2, Ä2-5: sonst nähme «Hinzufügen»
  // nach dem Hin- und Zurückschalten still den alten Wert)
  function rohOffen() {
    const lager = draft.art === 'lager';
    const frei = lager && draft.katalog === 'frei';
    const cut = lager && (!istGanz(draft) || cutOn);
    return { L: !lager || cut, B: !lager || cut, formatL: frei, formatB: frei, kgFormat: frei, 'e:laengs': !lager, 'e:quer': !lager, pos: true };
  }
  const rohAktivOffen = () => { const offen = rohOffen(); return matRohAktiv(draft).filter((k) => offen[k]); };

  function renderEditor() {
    if (!ready) return;
    const lager = draft.art === 'lager';
    const frei = lager && draft.katalog === 'frei';
    const cut = lager && (!istGanz(draft) || cutOn);
    document.querySelectorAll('[data-mat-art]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.matArt === draft.art)));
    $('matLager').hidden = !lager;
    $('matBars').hidden = lager;
    $('matFrei').hidden = !frei;
    if (lager) {
      if (!focused($('matKatalog'))) $('matKatalog').value = frei ? 'frei' : draft.katalog;
      $('matCut').checked = cut;
      const k = katalogById(draft.katalog);
      $('matKatalogInfo').textContent = k
        ? `${k.familie}, ${k.sorte} · längs ${k.laengs} · quer ${k.quer} · ${k.asL}/${k.asQ} mm²/m · ganze Matte ${mText(k.formatL)} × ${mText(k.formatB)} m, ${fixed(k.kg, 1)} kg`
        : 'Typ, Format und Gewicht der ganzen Matte aus der Liste des Händlers.';
      if (frei) {
        setVal('matTyp', draft.typ || '');
        setRoh('matFormatL', 'formatL', draft.formatL ? cm(draft.formatL) : '');
        setRoh('matFormatB', 'formatB', draft.formatB ? cm(draft.formatB) : '');
        setRoh('matKg', 'kgFormat', draft.kgFormat ? String(draft.kgFormat) : '');
      }
    } else {
      if (!focused($('matDsL'))) $('matDsL').value = String(draft.laengs.ds);
      if (!focused($('matDsQ'))) $('matDsQ').value = String(draft.quer.ds);
      setRoh('matEL', 'e:laengs', String(draft.laengs.e));
      setRoh('matEQ', 'e:quer', String(draft.quer.e));
    }
    // Länge/Breite: Lagermatte ganz = Format (nur Anzeige), mit Zuschnitt oder Listenmatte frei
    const sizeFree = !lager || cut;
    $('matL').disabled = !sizeFree;
    $('matB').disabled = !sizeFree;
    if (sizeFree) { setRoh('matL', 'L', cm(draft.L)); setRoh('matB', 'B', cm(draft.B)); } else { setVal('matL', cm(draft.L)); setVal('matB', cm(draft.B)); }
    $('matSizeHelp').textContent = lager ? (cut ? 'Zuschnitt aus der Lagermatte' : 'Format der ganzen Matte – für ein Stück «Zuschnitt» wählen') : `Stäbe mittig verteilt, Überstand mindestens ${UE_MIN} mm`;
    renderBend();
    setRoh('matPos', 'pos', draft.pos ? String(draft.pos) : '');
    if (!focused($('matStk'))) {
      const stk = stkFieldText(draft); // ungültige Eingabe bleibt rot mit ihrer Meldung, auch nach dem Umschalten (Ä-6)
      $('matStk').value = stk.text;
      $('matStk').classList.toggle('invalid', Boolean(stk.error));
      $('matStk').title = stk.error;
    }
    setVal('matBem', draft.bemerkung || '');
    const editing = Boolean(editingId);
    $('matTitle').textContent = editing ? `Matte Pos. ${draft.pos ?? ''} bearbeiten` : 'Neue Matte';
    $('matCancel').hidden = !editing;
    $('matAdd').textContent = editing ? 'Übernehmen' : 'Hinzufügen';
    $('matAdd').title = editing ? 'Änderung in die Liste übernehmen (Strg+Enter)' : 'Matte zur Liste hinzufügen (Strg+Enter)';
    $('matAddNew').hidden = !editing;
    renderDraftViews();
  }

  function renderDraftViews() {
    if (!ready) return;
    const f = matteFigures(draft);
    const parts = [`<b class="nw">${fixed(f.m2, 2)} m²</b> je Matte`, `<b class="nw">${fixed(f.kgStk, 2)} kg</b> je Matte`, `Total <b class="nw">${fixed(f.kgTotal, 2)} kg</b>`];
    if (draft.art === 'liste') parts.push(`<span class="muted nw">${f.nL} + ${f.nQ} Stäbe · ${f.asL}/${f.asQ} mm²/m · Überstand ${Math.round(f.ueL)}/${Math.round(f.ueQ)} mm</span>`);
    else parts.push(`<span class="muted nw">${fixed(f.kgM2, 2)} kg/m²</span>`);
    $('matFigures').innerHTML = parts.join(' · ');
    $('matIssues').innerHTML = checkMatte(draft, { sorte: liste().sorte }).map((m) => `<li class="${m.level}">${esc(m.text)}</li>`).join('');
    drawSketch();
    drawProfile();
    $('matSketchInfo').textContent = matteText(draft) + (mattenLage(draft).sicher ? '' : ' · Lage der Querstäbe angenommen (Z-Matte)');
  }

  // ---------- gebogene Matte: Richtung, Schnellformen, Schenkeltabelle, Biegeform im Schnitt ----------
  // Die Schenkel bestimmen die Länge (Längsstäbe gebogen) bzw. Breite (Querstäbe gebogen); dieses Feld ist dann gesperrt.
  // Die Tabelle wird nur neu gebaut, wenn sich die Zahl der Schenkel ändert (sonst verlöre das Feld beim Tippen den Fokus).
  function renderBend() {
    const b = draft.biegung;
    if (!focused($('matBendStab'))) $('matBendStab').value = b ? b.stab : '';
    $('matBendBox').hidden = !b;
    if (!b) return;
    $(b.stab === 'quer' ? 'matB' : 'matL').disabled = true;
    $('matSizeHelp').textContent += ` · ${b.stab === 'quer' ? 'Breite' : 'Länge'} = Summe der Schenkel`;
    const t = $('matLegs');
    const n = b.schenkel.length;
    if (t.dataset.n !== String(n)) {
      t.dataset.n = String(n);
      t.innerHTML = '<thead><tr><th></th><th>Schenkel <small>cm</small></th><th>Knick danach <small>°</small></th><th></th></tr></thead><tbody>'
        + b.schenkel.map((x, i) => `<tr data-i="${i}"><td class="unit">${i + 1}</td><td><input type="text" inputmode="decimal" data-leg="L" aria-label="Schenkel ${i + 1} in cm"></td>`
          + `<td>${i < n - 1 ? `<input type="text" inputmode="decimal" data-leg="A" aria-label="Winkel nach Schenkel ${i + 1} in Grad" title="+ im Uhrzeigersinn, − dagegen">` : '<span class="muted">Ende</span>'}</td>`
          + `<td>${n > 2 ? `<button type="button" class="icon" data-leg-del title="Schenkel löschen" aria-label="Schenkel ${i + 1} löschen">✕</button>` : ''}</td></tr>`).join('')
        + '</tbody>';
    }
    t.querySelectorAll('tr[data-i]').forEach((tr) => {
      const x = b.schenkel[Number(tr.dataset.i)];
      const L = tr.querySelector('[data-leg="L"]'), A = tr.querySelector('[data-leg="A"]');
      if (L && !focused(L)) { L.value = cm(x.L); L.classList.remove('invalid'); }
      if (A && !focused(A)) { A.value = String(x.A); A.classList.remove('invalid'); }
    });
    $('matBendSum').textContent = `Summe ${cm(biegeSumme(b))} cm · Winkel + im Uhrzeigersinn, − dagegen`;
    $('matLegAdd').disabled = n >= BIEGE_MAX;
  }

  function drawProfile() {
    const b = draft.biegung;
    $('matProfileWrap').hidden = !b;
    if (!b) { $('matProfile').innerHTML = ''; return; }
    const w = Math.max(300, Math.round($('matSketch').clientWidth || 560));
    $('matProfile').innerHTML = biegeProfilSvg(draft, { width: w, height: Math.round(Math.max(150, Math.min(240, w * 0.32))) });
    const ds = biegeDs(draft);
    // Ummass der Form, wie sie gezeichnet ist (rechtwinklig zum ersten Schenkel), nicht schräg wie das Hüllrechteck der Stäbe
    const pts = outlinePoints(b.schenkel);
    const ext = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
    $('matProfileInfo').textContent = `Biegeform im Schnitt – ${biegeText(b)} · Ummass ${cm(Math.max(ext('x'), ext('y')))} × ${cm(Math.min(ext('x'), ext('y')))} cm`
      + (ds ? ` · Ø ${ds}, Biegerolle d3 = ${cm(rollDiameter(ds, 'd3'))} cm` : ' · Ø unbekannt') + ' · Masse aussen';
  }

  // Gesamtmass der gebogenen Richtung von aussen geändert (Zuschnitt aus, anderes Format): Schenkel nachziehen –
  // der längste Schenkel nimmt den Unterschied auf, sonst wieder ein einfacher Winkel
  function passeBiegung(d) {
    const b = d.biegung;
    if (!b) return;
    const D = b.stab === 'quer' ? d.B : d.L;
    const diff = D - biegeSumme(b);
    if (!diff) return;
    let i = 0;
    b.schenkel.forEach((x, j) => { if (x.L > b.schenkel[i].L) i = j; });
    if (b.schenkel[i].L + diff >= 50) b.schenkel[i].L += diff;
    else b.schenkel = biegeForm('winkel', D);
  }

  function initBend() {
    $('matBendForms').innerHTML = BIEGE_FORMEN.map((x) => `<button type="button" class="small" data-bend-form="${x.id}" title="${esc(x.title)}">${esc(x.name)}</button>`).join('');
    $('matBendStab').addEventListener('change', () => {
      const v = $('matBendStab').value;
      change((d) => {
        if (!v) { d.biegung = null; return; }
        if (d.biegung && d.biegung.stab === v) return;
        d.biegung = { stab: v, schenkel: biegeForm('winkel', v === 'quer' ? d.B : d.L) };
        Object.assign(d, mitBiegung(d));
      }, true);
    });
    $('matBendForms').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bend-form]');
      if (!btn || !draft.biegung) return;
      change((d) => {
        d.biegung = { ...d.biegung, schenkel: biegeForm(btn.dataset.bendForm, biegeSumme(d.biegung)) };
        Object.assign(d, mitBiegung(d));
      }, true);
    });
    const t = $('matLegs');
    t.addEventListener('input', (e) => {
      const el = e.target.closest('[data-leg]');
      const tr = el && el.closest('tr[data-i]');
      if (!tr || !draft.biegung) return;
      const i = Number(tr.dataset.i);
      const v = parseNumber(el.value);
      const ok = el.dataset.leg === 'L' ? Number.isFinite(v) && v > 0 && v <= 2000 : Number.isFinite(v) && Math.abs(v) >= 1 && Math.abs(v) <= 180;
      el.classList.toggle('invalid', !ok && el.value.trim() !== '');
      if (!ok) return;
      change((d) => {
        if (el.dataset.leg === 'L') d.biegung.schenkel[i].L = Math.round(v * 10);
        else d.biegung.schenkel[i].A = Math.round(v * 10) / 10;
        Object.assign(d, mitBiegung(d));
      }, true);
    });
    t.addEventListener('click', (e) => {
      const del = e.target.closest('[data-leg-del]');
      const tr = del && del.closest('tr[data-i]');
      if (!tr || !draft.biegung || draft.biegung.schenkel.length <= 2) return;
      change((d) => {
        d.biegung.schenkel.splice(Number(tr.dataset.i), 1);
        d.biegung.schenkel[d.biegung.schenkel.length - 1].A = 0;
        Object.assign(d, mitBiegung(d));
      }, true);
    });
    $('matLegAdd').addEventListener('click', () => {
      if (!draft.biegung || draft.biegung.schenkel.length >= BIEGE_MAX) return;
      change((d) => {
        const legs = d.biegung.schenkel;
        if (!legs[legs.length - 1].A) legs[legs.length - 1].A = 90;
        let i = 0;
        legs.forEach((x, j) => { if (x.L > legs[i].L) i = j; });
        const add = Math.min(300, legs[i].L - 100); // der längste Schenkel gibt ab (bleibt mind. 10 cm)
        if (add >= 50) { legs[i].L -= add; legs.push({ L: add, A: 0 }); } else legs.push({ L: 300, A: 0 });
        Object.assign(d, mitBiegung(d));
      }, true);
      const last = $('matLegs').querySelector('tr[data-i]:last-child [data-leg="L"]');
      if (last) { last.focus(); last.select(); }
    });
  }

  // ---------- Skizze: zoomen und schieben (matteZoomSvg) ----------
  // Ansicht { cx, cy, k } bleibt, solange die Matte gleich bleibt; neue Masse, Typ oder Stäbe = wieder ganze Matte.
  // Mausrad zoomt erst nach einem Klick in die Skizze (sonst scrollt die Seite) oder mit Strg; zwei Finger zoomen immer.
  const zm = { view: null, geo: '', w: 0, h: 0, active: false, ptr: new Map(), drag: null, raf: 0, hintAt: 0, hintT: 0, klein: false, fitZiel: null };
  const geoKey = (d) => JSON.stringify([d.art, d.katalog, d.L, d.B, d.formatL, d.formatB, d.laengs, d.quer, d.biegung && d.biegung.stab]);
  const frame = () => zoomRahmen(draft, { width: zm.w, height: zm.h });
  function drawSketch() {
    const box = $('matSketch');
    const g = geoKey(draft);
    if (g !== zm.geo) { zm.geo = g; zm.view = null; }
    zm.w = Math.max(300, Math.round(box.clientWidth || 560));
    // Breitbild «bis zum unteren Rand»: so hoch wie die Box (app.js setzt die Höhe), sonst nach der Breite
    zm.h = box.style.height && box.clientHeight > 200 ? Math.round(box.clientHeight) : Math.round(Math.max(240, Math.min(460, zm.w * 0.62)));
    const fr = frame();
    if (zm.view) zm.view = clampView(zm.view, fr);
    if (zm.view && !istGezoomt(zm.view, fr)) zm.view = null;
    box.innerHTML = matteZoomSvg(draft, { width: zm.w, height: zm.h, view: zm.view });
    const fit = fitView(fr);
    const k = (zm.view || fit).k;
    // kleiner Zuschnitt: eingepasst ist das Stück, nicht die ganze Matte – schieben geht schon da (Maus),
    // der Knopf wechselt zwischen ganzer Matte und Zuschnitt
    zm.klein = fit.k > fr.kMin + 1e-9;
    const ganz = clampView({ k: fr.kMin }, fr);
    const cur = zm.view ? clampView(zm.view, fr) : fit;
    const istGanz = Math.abs(cur.k - ganz.k) < 1e-9 && Math.hypot(cur.cx - ganz.cx, cur.cy - ganz.cy) * cur.k < 3;
    box.classList.toggle('zoomed', Boolean(zm.view));
    box.classList.toggle('pannable', zm.klein && !zm.view);
    box.setAttribute('aria-label', `Skizze ${matteText(draft)} – zoomen mit Mausrad nach Klick, + und −, schieben mit den Pfeiltasten, 0: ganze Matte`);
    $('matZoomIn').disabled = k >= fr.kMax - 1e-9;
    $('matZoomOut').disabled = k <= fr.kMin + 1e-9;
    const fitBtn = $('matZoomFit');
    const zuschnitt = zm.klein && istGanz;
    fitBtn.textContent = zuschnitt ? 'Zuschnitt' : 'Ganze Matte';
    fitBtn.title = zuschnitt ? 'Wieder den Zuschnitt einpassen (0 oder Doppelklick)' : 'Die ganze Matte zeigen (0)';
    fitBtn.disabled = !zuschnitt && istGanz;
    zm.fitZiel = zuschnitt || !zm.klein ? null : ganz;
  }
  // Ziehen, Pinch und Mausrad bündeln sich über requestAnimationFrame; Knöpfe, Tasten und Doppelklick zeichnen
  // sofort (rAF ruht, solange die Seite verdeckt ist – die Ansicht soll trotzdem gleich stimmen).
  const redraw = () => { if (!zm.raf) zm.raf = requestAnimationFrame(() => { zm.raf = 0; drawSketch(); }); };
  const setView = (v, sofort = false) => {
    zm.view = v;
    if (!sofort && !document.hidden) { redraw(); return; }
    if (zm.raf) { cancelAnimationFrame(zm.raf); zm.raf = 0; }
    drawSketch();
  };
  // Zeigerposition in Einheiten der Zeichnung (die Seite kann per CSS gezoomt sein)
  const pt = (e) => {
    const svg = $('matSketch').firstElementChild;
    const r = (svg || $('matSketch')).getBoundingClientRect();
    return { x: (e.clientX - r.left) * zm.w / Math.max(1, r.width), y: (e.clientY - r.top) * zm.h / Math.max(1, r.height) };
  };
  const mitte = (fr) => ({ x: zm.w / 2, y: (fr.area.y0 + fr.area.y1) / 2 });
  function zoomBy(f, at, sofort = false) {
    const fr = frame();
    const p = at || mitte(fr);
    setView(zoomUm(zm.view, f, p.x, p.y, fr), sofort);
  }
  function initZoom() {
    const box = $('matSketch');
    const activate = (on) => { zm.active = on; box.classList.toggle('active', on); };
    const hint = () => {
      const now = Date.now();
      if (now - zm.hintAt < 5000) return;
      zm.hintAt = now;
      $('matZoomHint').classList.add('show');
      clearTimeout(zm.hintT);
      zm.hintT = setTimeout(() => $('matZoomHint').classList.remove('show'), 1600);
    };
    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activate(true);
      if (document.activeElement !== box) box.focus({ preventScroll: true });
      zm.ptr.set(e.pointerId, pt(e));
      const fr = frame();
      const v0 = zm.view ? clampView(zm.view, fr) : fitView(fr);
      if (zm.ptr.size === 2) {
        const [a, b] = [...zm.ptr.values()];
        zm.drag = { pinch: true, d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0 };
      } else if (zm.ptr.size === 1) {
        const p = zm.ptr.get(e.pointerId);
        zm.drag = { x: p.x, y: p.y, v0, moved: false };
      }
      try { box.setPointerCapture(e.pointerId); } catch { /* ältere Browser */ }
    });
    box.addEventListener('pointermove', (e) => {
      if (!zm.ptr.has(e.pointerId) || !zm.drag) return;
      zm.ptr.set(e.pointerId, pt(e));
      const fr = frame();
      if (zm.drag.pinch) {
        if (zm.ptr.size < 2) return;
        const [a, b] = [...zm.ptr.values()];
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const v = zoomUm(zm.drag.v0, Math.hypot(a.x - b.x, a.y - b.y) / zm.drag.d0, zm.drag.m0.x, zm.drag.m0.y, fr);
        setView(schiebeView(v, m.x - zm.drag.m0.x, m.y - zm.drag.m0.y, fr));
        return;
      }
      const p = zm.ptr.get(e.pointerId);
      const dx = p.x - zm.drag.x, dy = p.y - zm.drag.y;
      if (!zm.drag.moved && Math.hypot(dx, dy) < 3) return;
      if (!zm.view && !zm.klein) return; // eingepasst: nichts zu schieben (ein kleiner Zuschnitt füllt das Bild, da schon)
      zm.drag.moved = true;
      box.classList.add('dragging');
      setView(schiebeView(zm.drag.v0, dx, dy, fr));
    });
    const up = (e) => {
      zm.ptr.delete(e.pointerId);
      if (zm.ptr.size === 1 && zm.drag && zm.drag.pinch) {
        const [p] = zm.ptr.values();
        zm.drag = { x: p.x, y: p.y, v0: zm.view ? clampView(zm.view, frame()) : fitView(frame()), moved: true };
      } else if (!zm.ptr.size) { zm.drag = null; box.classList.remove('dragging'); }
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('wheel', (e) => {
      if (!zm.active && !e.ctrlKey) { hint(); return; }
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      zoomBy(Math.exp(-clamp(e.deltaY * unit, -300, 300) * 0.0022), pt(e));
    }, { passive: false });
    box.addEventListener('dblclick', (e) => {
      if (zm.view) { setView(null, true); return; }
      const fr = frame();
      // hinein, bis eine Teilung rund 90 px breit ist (mindestens dreifach)
      const lay = fr.lay;
      const gaps = [lay.px, lay.py].flatMap((l) => l.slice(1).map((b, i) => b.p - l[i].p)).sort((a, b) => a - b);
      const g = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 150;
      const p = pt(e);
      setView(randFang(zoomUm(null, Math.max(3, 90 / g / fitView(fr).k), p.x, p.y, fr), fr), true);
    });
    box.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const fr = frame();
      const aw = fr.area.x1 - fr.area.x0, ah = fr.area.y1 - fr.area.y0;
      const pan = { ArrowLeft: [aw * 0.2, 0], ArrowRight: [-aw * 0.2, 0], ArrowUp: [0, ah * 0.2], ArrowDown: [0, -ah * 0.2] }[e.key];
      if (e.key === '+' || e.key === '=') zoomBy(1.5, null, true);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.5, null, true);
      else if (e.key === '0') setView(zm.fitZiel || null, true);
      else if (pan) setView(schiebeView(zm.view, pan[0], pan[1], fr), true);
      else if (e.key === 'Escape') { activate(false); box.blur(); return; }
      else return;
      e.preventDefault();
      activate(true);
    });
    box.addEventListener('blur', () => activate(false));
    document.addEventListener('pointerdown', (e) => { if (zm.active && !box.contains(e.target)) activate(false); }, true);
    $('matZoomIn').addEventListener('click', () => zoomBy(1.6, null, true));
    $('matZoomOut').addEventListener('click', () => zoomBy(1 / 1.6, null, true));
    $('matZoomFit').addEventListener('click', () => setView(zm.fitZiel || null, true));
  }

  function change(mutate, fields = false) {
    mutate(draft);
    if (fields) renderEditor(); else renderDraftViews();
    draftChanged(); // Entwurf mit der Arbeit im Browser sichern
  }

  // Eingabe in cm (auch «2,5» oder «240.5») → mm; null = ungültig
  // gerundet 0 mm («0.000001») ist ungültig, nicht still 0 (Gesamtprüfung 26.12.2026, E-3)
  const cmInput = (el) => { const v = parseNumber(el.value); const mm = Math.round(v * 10); return Number.isFinite(v) && v > 0 && v <= 2000 && mm >= 1 ? mm : null; };

  function init() {
    $('matKatalog').innerHTML = families.map((fam) => `<optgroup label="${esc(fam)}">${MATTEN_KATALOG.filter((k) => k.familie === fam).map((k) => `<option value="${k.id}">${esc(k.typ)} · ${mText(k.formatL)} × ${mText(k.formatB)} m · ${fixed(k.kg, 1)} kg</option>`).join('')}</optgroup>`).join('')
      + '<option value="frei">Andere Lagermatte (Typ, Format und Gewicht selbst eingeben) …</option>';
    const ds = MATTEN_DS.map((d) => `<option value="${d}">${d}</option>`).join('');
    $('matDsL').innerHTML = ds;
    $('matDsQ').innerHTML = ds;
    $('matSource').textContent = MATTEN_QUELLE;
    document.querySelectorAll('[data-mat-art]').forEach((b) => b.addEventListener('click', () => {
      const art = b.dataset.matArt;
      if (art === draft.art) return;
      change((d) => {
        d.art = art;
        if (art === 'lager' && !d.katalog) Object.assign(d, withKatalog(d, 'K188'));
      }, true);
    }));
    $('matKatalog').addEventListener('change', () => {
      const id = $('matKatalog').value;
      change((d) => {
        if (id === 'frei') {
          if (d.katalog !== 'frei') { d.katalog = 'frei'; d.typ = ''; }
        } else {
          const whole = d.art === 'lager' && d.L === d.formatL && d.B === d.formatB;
          Object.assign(d, withKatalog(d, id));
          if (whole && d.biegung) { d.L = d.formatL; d.B = d.formatB; passeBiegung(d); } // ganze Matte bleibt ganz
          else if (d.biegung && !((d.L <= d.formatL && d.B <= d.formatB) || (d.L <= d.formatB && d.B <= d.formatL))) {
            // gebogener Zuschnitt, der nicht mehr ins neue Format passt: begrenzen, der längste Schenkel nimmt es auf
            d.L = Math.min(d.L, d.formatL); d.B = Math.min(d.B, d.formatB); passeBiegung(d);
          }
        }
      }, true);
    });
    $('matCut').addEventListener('change', () => {
      cutOn = $('matCut').checked;
      change((d) => { if (!cutOn) { d.L = d.formatL; d.B = d.formatB; passeBiegung(d); } }, true);
    });
    // ungültig oder leer: Rohtext in den Entwurf, der Wert bleibt (E-2)
    const onSize = (id, keyName) => $(id).addEventListener('input', () => {
      const v = cmInput($(id));
      $(id).classList.toggle('invalid', v === null && $(id).value.trim() !== '');
      change((d) => { if (v !== null) { matRohWeg(d, keyName); d[keyName] = v; } else matRohSetzen(d, keyName, $(id).value); });
      $(id).title = v === null && $(id).value.trim() ? matRohMeldung(draft, keyName) : '';
    });
    onSize('matL', 'L');
    onSize('matB', 'B');
    const onFormat = (id, keyName) => {
      $(id).addEventListener('input', () => {
        const ok = cmInput($(id)) !== null;
        $(id).classList.toggle('invalid', !ok && $(id).value.trim() !== '');
        change((d) => { if (ok) matRohWeg(d, keyName); else matRohSetzen(d, keyName, $(id).value); }); // gültig: übernommen beim Verlassen
        $(id).title = !ok && $(id).value.trim() ? matRohMeldung(draft, keyName) : '';
      });
      $(id).addEventListener('change', () => {
        const v = cmInput($(id));
        if (v === null) return;
        change((d) => {
          const whole = d.L === d.formatL && d.B === d.formatB && !cutOn;
          d[keyName] = v;
          if (whole) { d.L = d.formatL; d.B = d.formatB; passeBiegung(d); }
        }, Boolean(draft.biegung)); // gebogen: Schenkeltabelle und Summe nachführen
        setVal('matL', cm(draft.L));
        setVal('matB', cm(draft.B));
      });
    };
    onFormat('matFormatL', 'formatL');
    onFormat('matFormatB', 'formatB');
    $('matTyp').addEventListener('input', () => change((d) => { d.typ = $('matTyp').value.slice(0, 40); }));
    $('matKg').addEventListener('input', () => {
      const v = parseNumber($('matKg').value);
      const ok = Number.isFinite(v) && v > 0 && v <= 5000 && Math.round(v * 100) >= 1; // mehr nähme die Datei nicht an; gerundet 0 kg ungültig (E-3)
      $('matKg').classList.toggle('invalid', !ok && $('matKg').value.trim() !== '');
      change((d) => { if (ok) { matRohWeg(d, 'kgFormat'); d.kgFormat = Math.round(v * 100) / 100; } else matRohSetzen(d, 'kgFormat', $('matKg').value); });
      $('matKg').title = !ok && $('matKg').value.trim() ? matRohMeldung(draft, 'kgFormat') : '';
    });
    const onBars = (dir, field, id) => $(id).addEventListener(field === 'ds' ? 'change' : 'input', () => {
      const v = parseNumber($(id).value);
      // Abstand in ganzen mm von 20 bis 1000 wie in der Datei (sanitizeMatte; darunter galten still 150 mm): «1,5» oder «0.4»
      // nicht still gerundet (E-3)
      const ok = Number.isFinite(v) && v > 0 && (field === 'ds' || (v >= 20 && v <= 1000 && Number.isInteger(v)));
      if (field === 'e') $(id).classList.toggle('invalid', !ok && $(id).value.trim() !== '');
      if (field === 'e') {
        change((d) => { if (ok) { matRohWeg(d, `e:${dir}`); d[dir] = { ...d[dir], e: v }; } else matRohSetzen(d, `e:${dir}`, $(id).value); });
        $(id).title = !ok && $(id).value.trim() ? matRohMeldung(draft, `e:${dir}`) : '';
      } else if (ok) change((d) => { d[dir] = { ...d[dir], [field]: v }; });
    });
    onBars('laengs', 'ds', 'matDsL');
    onBars('laengs', 'e', 'matEL');
    onBars('quer', 'ds', 'matDsQ');
    onBars('quer', 'e', 'matEQ');
    $('matPos').addEventListener('input', () => {
      const t = $('matPos').value.trim();
      const v = /^\d+$/.test(t) ? Number(t) : NaN;
      const ok = !t || (v >= 1 && v <= 99999); // bis 99999 wie in der Datei und im Stäbe-Editor (G-2)
      $('matPos').classList.toggle('invalid', !ok);
      change((d) => { if (ok) { matRohWeg(d, 'pos'); d.pos = t ? v : null; } else matRohSetzen(d, 'pos', $('matPos').value); });
      $('matPos').title = ok ? '' : matRohMeldung(draft, 'pos');
    });
    // wie bei Stäben: keine ganze Zahl («2,5»), Tippfehler, negativ oder über der Höchstzahl → rot mit Meldung, nie still gerundet.
    // Die ungültige Eingabe kommt als stkText in den Entwurf: beim Umschalten und nach dem Neuladen steht sie wieder rot da.
    $('matStk').addEventListener('input', () => {
      const text = $('matStk').value;
      const c = stkCheck(text);
      $('matStk').classList.toggle('invalid', Boolean(c.error));
      $('matStk').title = c.error;
      change((d) => {
        if (c.error) d.stkText = text;
        else { delete d.stkText; if (c.value !== null) d.stk = c.value; }
      });
    });
    $('matBem').addEventListener('input', () => change((d) => { d.bemerkung = $('matBem').value.slice(0, 200); }));
    $('matAdd').addEventListener('click', () => addOrUpdate(false));
    $('matAddNew').addEventListener('click', () => addOrUpdate(true));
    $('matCancel').addEventListener('click', () => { fresh(); cutOn = draft.art === 'lager' && !istGanz(draft); renderEditor(); draftChanged(); });
    initList();
    initZoom();
    initBend();
    draft = firstDraft();
    base = key(draft);
    cutOn = false;
    ready = true;
  }

  // Meldung zu einem rot markierten Feld: Feld (aria-label oder Text der Beschriftung ohne Einheit) und Wert
  function badFieldText(el) {
    let name = el.getAttribute('aria-label');
    if (!name) {
      const label = el.closest('label');
      const copy = label ? label.cloneNode(true) : null;
      if (copy) copy.querySelectorAll('input, select, button, textarea, small').forEach((x) => x.remove());
      name = copy ? copy.textContent.replace(/\s+/g, ' ').trim() : '';
    }
    const value = String(el.value || '').trim();
    const shown = value.length > 40 ? `${value.slice(0, 40)} …` : value;
    return value ? `Eingabe prüfen: ${name || 'Feld'} «${shown}» ist ungültig oder ausserhalb des erlaubten Bereichs.` : `Eingabe prüfen: ${name || 'Feld'} ist leer.`;
  }

  function addOrUpdate(asNew) {
    const bad = badField();
    if (bad) {
      bad.classList.add('invalid');
      bad.focus();
      toast(bad.title && bad.title.includes('«') ? `Eingabe prüfen: ${bad.title}` : badFieldText(bad), 6000);
      return false;
    }
    const roh = rohAktivOffen()[0]; // ungültige Eingabe, deren Feld gerade nicht zu sehen ist (E-2)
    if (roh) { toast(`Eingabe prüfen: ${matRohMeldung(draft, roh)}`, 6000); renderEditor(); return false; }
    const errors = checkMatte(draft, { sorte: liste().sorte }).filter((m) => m.level === 'error');
    if (errors.length) { toast(errors[0].text, 6000); return false; }
    const l = liste();
    const editing = Boolean(editingId) && !asNew;
    if (!editing && l.matten.length >= LIMITS.positionen) { toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen.`); return false; }
    const id = editing ? editingId : newId();
    const pos = asNew ? nextMattePos(l) : (draft.pos || (editing ? (l.matten.find((m) => m.id === id) || {}).pos : null) || nextMattePos(l));
    const m = sanitizeMatte({ ...draft, id, pos }, l.matten.length);
    if (l.matten.some((x) => x.pos === m.pos && x.id !== id)) toast(`Pos. ${m.pos} gibt es schon – «Neu nummerieren» räumt auf.`);
    changeModel(() => {
      const list = liste().matten;
      const i = list.findIndex((x) => x.id === id);
      if (editing && i >= 0) list[i] = m; else list.push(m);
    });
    fresh(m);
    $('matPos').value = ''; // auch wenn das Feld noch den Fokus hat (Strg+Enter)
    $('matBem').value = '';
    renderEditor();
    const row = document.querySelector(`#matTable tr[data-id="${id}"]`);
    if (row) { flash([row]); row.scrollIntoView({ block: 'nearest' }); }
    return true;
  }

  async function editMat(id) {
    if (id === editingId) return;
    if (!(await confirmDraft())) return;
    const m = liste().matten.find((x) => x.id === id);
    if (!m) return;
    draft = clone(m);
    editingId = id;
    cutOn = draft.art === 'lager' && !istGanz(draft);
    base = key(draft);
    renderEditor();
    draftChanged();
    document.querySelectorAll('#matTable tr[data-id]').forEach((tr) => tr.classList.toggle('row-sel', tr.dataset.id === id));
    if (window.matchMedia('(max-width: 980px)').matches) $('matCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- Liste ----------
  function rowHtml(m, i, n, rs, l) {
      const f = matteFigures(m);
      const mark = rs.marks.get(m.id);
      const issues = checkMatte(m, { sorte: l.sorte }).filter((x) => x.level !== 'hint');
      // schmale Spalte (Raster, Handy): Umbruch nur, wo nötig (OU-3, Ä2-7) – «Ø 10/150» bleibt beisammen, «·» am
      // Zeilenende; «Listen-matte» nur mit weichem Trennstrich; Typname («HX 424.63») nur, wenn er allein keine Zeile findet
      const typ = m.art === 'liste'
        ? `<span class="mat-typ">Listen&shy;matte</span><small>Ø&nbsp;${m.laengs.ds}/${m.laengs.e}&nbsp;· Ø&nbsp;${m.quer.ds}/${m.quer.e}</small>`
        : `<span class="mat-typ">${esc(m.typ || 'Lagermatte')}</span>${f.cut ? '<small>Zuschnitt</small>' : ''}`;
      const bent = m.biegung ? `<small class="mat-bent">${bentHtml(biegeText(m.biegung, { kurz: true }))}</small>` : '';
      return `<tr data-id="${m.id}"${m.id === editingId ? ' class="row-sel"' : ''}>`
        + `<td class="pos">${m.pos}${mark ? `<span class="rev-badge" title="geändert oder neu in Revision ${esc(mark)}">${revMarkSvg(mark, { size: 15, minPx: REV_MARK_PX })}</span>` : ''}${issues.length ? ` <span class="warn-dot" title="${esc(issues.map((x) => x.text).join('\n'))}">!</span>` : ''}</td>`
        + `<td><input type="text" inputmode="numeric" class="cell-stk" value="${m.stk}" aria-label="Stückzahl Pos. ${m.pos}"></td>`
        + `<td class="mat-typ-cell">${typ}${bent}</td>`
        + `<td class="num">${mText(m.L)}</td><td class="num">${mText(m.B)}</td><td class="num">${fixed(f.kgStk, 2)}</td><td class="num">${fixed(f.kgTotal, 2)}</td>`
        + `<td class="mat-mini" title="${esc(matteText(m))}">${matteSvg(m, { width: 150, height: 64, small: true, fixedSize: false })}</td>`
        + `<td><input type="text" class="cell-bem" value="${esc(m.bemerkung)}" aria-label="Bemerkung Pos. ${m.pos}"${m.bemerkung ? ` title="${esc(m.bemerkung)}"` : ''}></td>`
        + `<td class="tools"><button type="button" class="icon" data-act="up" title="nach oben" aria-label="Pos. ${m.pos} nach oben"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="icon" data-act="down" title="nach unten" aria-label="Pos. ${m.pos} nach unten"${i === n - 1 ? ' disabled' : ''}>↓</button><button type="button" class="icon" data-act="dup" title="Duplizieren" aria-label="Pos. ${m.pos} duplizieren">⧉</button><button type="button" class="icon" data-act="edit" title="Bearbeiten" aria-label="Pos. ${m.pos} bearbeiten">✎</button><button type="button" class="icon del" data-act="del" title="Löschen" aria-label="Pos. ${m.pos} löschen">✕</button></td></tr>`;
  }

  function renderRow(id) {
    const l = liste();
    const i = l.matten.findIndex((x) => x.id === id);
    const tr = document.querySelector(`#matTable tr[data-id="${id}"]`);
    if (i < 0 || !tr) { renderList(); return; }
    tr.outerHTML = rowHtml(l.matten[i], i, l.matten.length, revState(), l);
  }

  function renderList() {
    if (!ready) return;
    const l = liste();
    if (editingId && !l.matten.some((x) => x.id === editingId)) { fresh(); renderEditor(); } // z. B. nach Rückgängig
    const rs = revState();
    const n = l.matten.length;
    const rows = l.matten.map((m, i) => rowHtml(m, i, n, rs, l));
    $('matTable').innerHTML = '<thead><tr><th>Pos.</th><th>Stk.</th><th>Typ</th><th class="num">Länge<br>m</th><th class="num">Breite<br>m</th><th class="num">kg<br>je Stk.</th><th class="num">kg<br>total</th><th>Skizze</th><th>Bemerkung</th><th></th></tr></thead>'
      + `<tbody>${rows.join('') || '<tr><td colspan="10" class="empty">Noch keine Matten – Lagermatte oder Listenmatte wählen, Stückzahl eingeben, «Hinzufügen».</td></tr>'}</tbody>`;
    $('matCount').textContent = n ? `(${n})` : '';
    $('matRenumber').disabled = n < 2;
    const removed = rs.perRev.flatMap((r) => r.removed.map((p) => `Pos. ${p} (rev. ${r.index})`));
    $('matRemoved').hidden = !removed.length;
    $('matRemoved').textContent = removed.length ? `Entfallen: ${removed.join(', ')}` : '';
  }

  function initList() {
    const table = $('matTable');
    table.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-id]');
      if (!row) return;
      const id = row.dataset.id;
      const act = event.target.closest('[data-act]');
      if (act) {
        const list = liste().matten;
        const i = list.findIndex((m) => m.id === id);
        if (i < 0) return;
        if (act.dataset.act === 'edit') { editMat(id); return; }
        if (act.dataset.act === 'dup' && list.length >= LIMITS.positionen) { toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen.`); return; }
        changeModel(() => {
          const ms = liste().matten;
          if (act.dataset.act === 'up' && i > 0) [ms[i - 1], ms[i]] = [ms[i], ms[i - 1]];
          if (act.dataset.act === 'down' && i < ms.length - 1) [ms[i + 1], ms[i]] = [ms[i], ms[i + 1]];
          if (act.dataset.act === 'dup') ms.splice(i + 1, 0, { ...clone(ms[i]), id: newId(), pos: nextMattePos(liste()) });
          if (act.dataset.act === 'del') ms.splice(i, 1);
        });
        if (act.dataset.act === 'del') {
          if (editingId === id) { fresh(); renderEditor(); }
          toast('Matte gelöscht – Strg+Z holt sie zurück.');
        } else {
          const again = document.querySelector(`#matTable tr[data-id="${id}"] [data-act="${act.dataset.act}"]`);
          if (again && !again.disabled) again.focus();
        }
        return;
      }
      if (event.target.closest('input, select, button, label')) return;
      editMat(id);
    });
    table.addEventListener('change', (event) => {
      const row = event.target.closest('tr[data-id]');
      const m = row && liste().matten.find((x) => x.id === row.dataset.id);
      if (!m) return;
      if (event.target.classList.contains('cell-stk')) {
        const c = stkCheck(event.target.value);
        if (c.error || c.value === null) {
          toast(`${c.error || `Stk. «${event.target.value}» ist keine gültige Zahl.`} Pos. ${m.pos} behält ${m.stk} Stk.`, 6000);
          event.target.value = m.stk;
          return;
        }
        // gültige Zahl aus der Zeile ersetzt auch eine ungültige Eingabe im Formular (wie bei Stäben, Ä2-4)
        commit(() => { m.stk = c.value; if (editingId === m.id) { draft.stk = m.stk; delete draft.stkText; } });
      } else if (event.target.classList.contains('cell-bem')) {
        commit(() => { m.bemerkung = event.target.value.slice(0, 200); if (editingId === m.id) draft.bemerkung = m.bemerkung; });
      } else return;
      // sonst landete der Fokus (Tab) auf der Seite, und ein Klick auf einen Knopf einer anderen Zeile ginge verloren
      const id = m.id;
      setTimeout(() => {
        const a = document.activeElement;
        const tr = a && a.closest ? a.closest('#matTable tr[data-id]') : null;
        const cls = tr && tr.dataset.id === id ? ['cell-stk', 'cell-bem'].find((c) => a.classList.contains(c)) : null;
        const act = tr && tr.dataset.id === id && a.dataset ? a.dataset.act : null;
        renderRow(id);
        renderSummary();
        if (editingId === id) renderEditor();
        if (cls || act) {
          const el = document.querySelector(`#matTable tr[data-id="${id}"] ${cls ? `.${cls}` : `[data-act="${act}"]`}`);
          if (el) el.focus();
        }
      });
    });
    $('matRenumber').addEventListener('click', async () => {
      if (liste().revisionen.length) {
        const choice = await askChoice({
          title: 'Matten neu nummerieren?',
          text: 'Die Liste hat schon Revisionen: Pläne und Lieferant kennen die bisherigen Nummern. Jede verschobene Nummer zählt danach als Änderung der laufenden Revision.',
          choices: [{ value: 'go', label: 'Neu nummerieren' }, { value: 'cancel', label: 'Abbrechen', primary: true }],
        });
        if (choice !== 'go') return;
      }
      changeModel(() => {
        liste().matten.forEach((m, i) => { m.pos = i + 1; });
        if (editingId) { const m = liste().matten.find((x) => x.id === editingId); if (m) draft.pos = m.pos; }
      });
      if (editingId) renderEditor();
    });
  }

  // ---------- Zusammenzug ----------
  function renderSummary() {
    if (!ready) return;
    const s = summarizeMatten(liste());
    const rows = s.lager.map((r) => `<tr><td>${esc(r.typ)}</td><td class="num">${r.stk}</td><td class="num muted">${r.zuschnitt ? `${r.ganz} ganz, ${r.zuschnitt} ${r.zuschnitt === 1 ? 'Zuschnitt' : 'Zuschnitte'}` : ''}</td><td class="num">${fixed(r.m2, 2)}</td><td class="num">${fixed(r.kg, 2)}</td></tr>`);
    if (s.liste.stk) rows.push(`<tr><td>Listenmatten</td><td class="num">${s.liste.stk}</td><td></td><td class="num">${fixed(s.liste.m2, 2)}</td><td class="num">${fixed(s.liste.kg, 2)}</td></tr>`);
    $('matSummary').innerHTML = `<table class="sum-table mat-sum"><thead><tr><th>Typ</th><th class="num">Stück</th><th></th><th class="num">Fläche m²</th><th class="num">Gewicht kg</th></tr></thead>`
      + `<tbody>${rows.join('') || '<tr><td colspan="5" class="empty">–</td></tr>'}</tbody>`
      + `<tfoot><tr><td colspan="4">Total Lagermatten</td><td class="num">${fixed(s.lagerKg, 2)} kg</td></tr>${s.liste.stk ? `<tr><td colspan="4">Total Listenmatten</td><td class="num">${fixed(s.listeKg, 2)} kg</td></tr>` : ''}</tfoot></table>`
      + `<p class="sum-total"><span>Anzahl Positionen <b>${s.anzahl}</b></span><span class="sum-main">Gesamttotal <b>${fixed(s.totalKg, 2)} kg</b></span>${gehaltHtml(listeGehalt(liste(), s.totalKg))}<span class="muted">Stahlsorte ${esc(liste().sorte)}</span></p>`;
    renderCuts();
  }

  // ---------- Schneideskizze (matten-schnitt.js) ----------
  // Der Plan rechnet bei grossen Listen spürbar (1500 Stücke ≈ 0.2 s): nur neu, wenn sich Zuschnitte ändern.
  let cutMemo = { key: null, plan: null };
  const cutKey = (l) => (l.matten || []).filter((m) => m.art === 'lager').map((m) => [m.id, m.pos, m.stk, m.katalog, m.typ, m.L, m.B, m.formatL, m.formatB, m.kgFormat].join(',')).join(';');
  function renderCuts() {
    const card = $('matCutCard');
    const l = liste();
    if (!card || l.art !== 'matten') { if (card) card.hidden = true; return; }
    const key = cutKey(l);
    if (cutMemo.key !== key) cutMemo = { key, plan: schnittPlan(l) };
    const plan = cutMemo.plan;
    card.hidden = !plan.hatZuschnitte;
    if (card.hidden) { $('matCuts').innerHTML = ''; return; }
    let n = 0;
    const groups = plan.gruppen.map((g) => {
      const facts = g.zuViele
        ? `<p class="cut-warn">${g.stueck} Zuschnitte – mehr als ${MAX_TEILE}: keine Skizze.</p>`
        : `<p class="cut-facts"><b>${g.matten} ${g.matten === 1 ? 'Matte' : 'Matten'}</b> für ${g.stueck} ${g.stueck === 1 ? 'Zuschnitt' : 'Zuschnitte'}${g.ganz ? ` · dazu ${g.ganz} ganze` : ''} · Reste ${fixed(g.verschnittM2, 2)} m² · ${fixed(g.verschnittKg, 1)} kg (${fixed(g.verschnittPct, 0)} %)</p>`;
      const figs = g.bilder.map((b) => {
        const t = bildText(b);
        return `<figure class="cut-fig">${schnittSvg(g, b, { ...SCHNITT_BILDSCHIRM, id: `cut${n++}` })}<figcaption><b>${esc(t.welche)}</b>: ${esc(t.teile)}</figcaption></figure>`;
      }).join('');
      return `<div class="cut-group"><h3>${esc(g.typ)} <span class="muted">${fixed(g.FL / 10, g.FL % 10 ? 1 : 0)} × ${fixed(g.FB / 10, g.FB % 10 ? 1 : 0)} cm</span></h3>${facts}${figs ? `<div class="cut-figs">${figs}</div>` : ''}</div>`;
    });
    const zuGross = plan.passtNicht.length
      ? `<p class="cut-warn">${plan.passtNicht.map((p) => `Pos. ${esc(p.pos)}`).join(', ')}: Zuschnitt grösser als die ganze Matte – nicht im Plan.</p>` : '';
    $('matCuts').innerHTML = zuGross + groups.join('');
  }

  return {
    init,
    renderEditor,
    renderList,
    renderSummary,
    addOrUpdate,
    dirty,
    confirmDraft,
    reset() { draft = firstDraft(); editingId = null; cutOn = false; base = key(draft); renderEditor(); },
    // Probezeile für die leere Liste (app.js watchListFit): die erste Matte, wie sie der Editor vorschlägt
    probeRow() { return rowHtml({ ...firstDraft(), id: '', pos: 1 }, 0, 1, { marks: new Map() }, liste()); },
    // Sicherung im Browser: Entwurf im Editor mit Vergleichsstand – eine halb erfasste Matte übersteht so das Neuladen
    getWork() { return ready ? { draft: clone(draft), editingId, base, cutOn } : null; },
    setWork(w) {
      if (!w || !w.draft || typeof w.draft !== 'object' || Array.isArray(w.draft)) return;
      const editing = typeof w.editingId === 'string' && liste().matten.some((x) => x.id === w.editingId) ? w.editingId : null;
      const d = sanitizeMatte(w.draft);
      const pos = w.draft.pos === null || w.draft.pos === undefined ? null : d.pos;
      draft = { ...d, id: editing, pos };
      if (typeof w.draft.stkText === 'string' && stkCheck(w.draft.stkText).error) draft.stkText = w.draft.stkText.slice(0, 40);
      // ungültige Eingaben der übrigen Felder (E-2): nur bekannte Felder, Text gekürzt; ob sie noch gelten, sagt matRoh
      const roh = {};
      for (const k of MAT_ROH) { const e = w.draft.roh && w.draft.roh[k]; if (e && typeof e.t === 'string' && typeof e.b === 'string') roh[k] = { t: e.t.slice(0, 40), b: e.b.slice(0, 40) }; }
      if (Object.keys(roh).length) draft.roh = roh;
      editingId = editing;
      base = !editing && typeof w.base === 'string' ? w.base : key(draft);
      cutOn = Boolean(w.cutOn) && draft.art === 'lager';
      renderEditor();
    },
  };
}
