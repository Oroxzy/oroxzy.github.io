// Oberfläche der Mattenliste: Editor einer Matte, Skizze, Liste und Zusammenzug. app.js schaltet je nach
// liste.art zwischen Stabliste und Mattenliste um und reicht die gemeinsamen Funktionen herein (Ändern mit
// Rückgängig, Meldungen, Revisionsstand). Der Editor-Entwurf liegt nur hier (nicht im Verlauf); erst
// «Hinzufügen» / «Übernehmen» ändert die Liste.
import { escapeHtml as esc, fixed, parseNumber } from '../shared/format.js';
import { flash } from '../shared/flash.js';
import { MATTEN_KATALOG, MATTEN_DS, MATTEN_QUELLE, UE_MIN, katalogById, createMatte, withKatalog, sanitizeMatte, matteFigures, checkMatte, summarizeMatten, matteText, nextMattePos } from './matten.js';
import { matteSvg, mattenLage } from './matten-svg.js';
import { evalExpr } from './inputs.js';
import { revMarkSvg } from './revision.js';

const $ = (id) => document.getElementById(id);
const clone = (x) => JSON.parse(JSON.stringify(x));
const cm = (mm) => { const v = Math.round(Number(mm) || 0) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const mText = (mm) => fixed((Number(mm) || 0) / 1000, 2);
const key = (d) => JSON.stringify([d.pos || null, d.stk, d.art, d.katalog, d.typ, d.L, d.B, d.formatL, d.formatB, d.kgFormat, d.laengs, d.quer, d.bemerkung || '']);

export function createMattenUi({ liste, changeModel, toast, revState, newId, LIMITS, askChoice }) {
  let draft = createMatte();
  let editingId = null;
  let base = key(draft);
  let ready = false;
  // erste Matte passend zur Stahlsorte der Liste (B500A: K-Matte, sonst HX-Matte B500B)
  const firstDraft = () => createMatte(withKatalog(createMatte(), liste().sorte === 'B500A' ? 'K188' : 'HX257.51'));

  const families = [...new Set(MATTEN_KATALOG.map((k) => k.familie))];
  const focused = (el) => document.activeElement === el;
  const setVal = (id, v) => { const el = $(id); if (!focused(el)) el.value = v; };

  function fresh(from = draft) {
    // nächste Matte: Art, Typ, Format und Stäbe bleiben stehen, Pos.-Nr. und Bemerkung nicht
    draft = { ...clone(from), id: null, pos: null, bemerkung: '' };
    editingId = null;
    base = key(draft);
  }

  function dirty() {
    if (editingId) {
      const m = liste().matten.find((x) => x.id === editingId);
      return !m || key(sanitizeMatte(draft)) !== key(m);
    }
    return key(draft) !== base;
  }

  // ---------- Editor ----------
  function renderEditor() {
    if (!ready) return;
    const lager = draft.art === 'lager';
    const frei = lager && draft.katalog === 'frei';
    const cut = lager && (draft.L !== draft.formatL || draft.B !== draft.formatB || $('matCut').checked);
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
        setVal('matFormatL', draft.formatL ? cm(draft.formatL) : '');
        setVal('matFormatB', draft.formatB ? cm(draft.formatB) : '');
        setVal('matKg', draft.kgFormat ? String(draft.kgFormat) : '');
      }
    } else {
      if (!focused($('matDsL'))) $('matDsL').value = String(draft.laengs.ds);
      if (!focused($('matDsQ'))) $('matDsQ').value = String(draft.quer.ds);
      setVal('matEL', String(draft.laengs.e));
      setVal('matEQ', String(draft.quer.e));
    }
    // Länge/Breite: Lagermatte ganz = Format (nur Anzeige), mit Zuschnitt oder Listenmatte frei
    const sizeFree = !lager || cut;
    $('matL').disabled = !sizeFree;
    $('matB').disabled = !sizeFree;
    setVal('matL', cm(draft.L));
    setVal('matB', cm(draft.B));
    $('matSizeHelp').textContent = lager ? (cut ? 'Zuschnitt aus der Lagermatte' : 'Format der ganzen Matte – für ein Stück «Zuschnitt» wählen') : `Stäbe mittig verteilt, Überstand mindestens ${UE_MIN} mm`;
    setVal('matPos', draft.pos ? String(draft.pos) : '');
    setVal('matStk', String(draft.stk));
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
    const box = $('matSketch');
    const w = Math.max(300, Math.round(box.clientWidth || 560));
    // Breitbild «bis zum unteren Rand»: im Seitenverhältnis ohne Obergrenze (die Breite wählt dann app.js)
    // Breitbild «bis zum unteren Rand»: so hoch wie die Box (app.js setzt die Höhe), sonst nach der Breite
    const h = box.style.height && box.clientHeight > 200 ? Math.round(box.clientHeight) : Math.round(Math.max(240, Math.min(460, w * 0.62)));
    box.innerHTML = matteSvg(draft, { width: w, height: h, fixedSize: false });
    const svg = box.firstElementChild;
    if (svg) svg.setAttribute('aria-label', matteText(draft));
    $('matSketchInfo').textContent = matteText(draft) + (mattenLage(draft).sicher ? '' : ' · Lage der Querstäbe angenommen (Z-Matte)');
  }

  function change(mutate, fields = false) {
    mutate(draft);
    if (fields) renderEditor(); else renderDraftViews();
  }

  // Eingabe in cm (auch «2,5» oder «240.5») → mm; null = ungültig
  const cmInput = (el) => { const v = parseNumber(el.value); return Number.isFinite(v) && v > 0 && v <= 2000 ? Math.round(v * 10) : null; };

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
          Object.assign(d, withKatalog(d, id));
        }
      }, true);
    });
    $('matCut').addEventListener('change', () => change((d) => {
      if (!$('matCut').checked) { d.L = d.formatL; d.B = d.formatB; }
    }, true));
    const onSize = (id, keyName) => $(id).addEventListener('input', () => {
      const v = cmInput($(id));
      $(id).classList.toggle('invalid', v === null && $(id).value.trim() !== '');
      if (v !== null) change((d) => { d[keyName] = v; });
    });
    onSize('matL', 'L');
    onSize('matB', 'B');
    const onFormat = (id, keyName) => $(id).addEventListener('input', () => {
      const v = cmInput($(id));
      if (v === null) return;
      change((d) => {
        const whole = d.L === d.formatL && d.B === d.formatB && !$('matCut').checked;
        d[keyName] = v;
        if (whole) { d.L = d.formatL; d.B = d.formatB; }
      });
      setVal('matL', cm(draft.L));
      setVal('matB', cm(draft.B));
    });
    onFormat('matFormatL', 'formatL');
    onFormat('matFormatB', 'formatB');
    $('matTyp').addEventListener('input', () => change((d) => { d.typ = $('matTyp').value.slice(0, 40); }));
    $('matKg').addEventListener('input', () => {
      const v = parseNumber($('matKg').value);
      if (Number.isFinite(v) && v > 0) change((d) => { d.kgFormat = Math.round(v * 100) / 100; });
    });
    const onBars = (dir, field, id) => $(id).addEventListener(field === 'ds' ? 'change' : 'input', () => {
      const v = parseNumber($(id).value);
      if (Number.isFinite(v) && v > 0) change((d) => { d[dir] = { ...d[dir], [field]: field === 'e' ? Math.round(v) : v }; });
    });
    onBars('laengs', 'ds', 'matDsL');
    onBars('laengs', 'e', 'matEL');
    onBars('quer', 'ds', 'matDsQ');
    onBars('quer', 'e', 'matEQ');
    $('matPos').addEventListener('input', () => { const v = parseInt($('matPos').value, 10); change((d) => { d.pos = v > 0 ? v : null; }); });
    $('matStk').addEventListener('input', () => {
      const v = evalExpr($('matStk').value);
      const ok = Number.isFinite(v) && v >= 0 && v <= LIMITS.stk;
      $('matStk').classList.toggle('invalid', !ok && $('matStk').value.trim() !== '');
      if (ok) change((d) => { d.stk = Math.round(v); });
    });
    $('matBem').addEventListener('input', () => change((d) => { d.bemerkung = $('matBem').value.slice(0, 200); }));
    $('matAdd').addEventListener('click', () => addOrUpdate(false));
    $('matAddNew').addEventListener('click', () => addOrUpdate(true));
    $('matCancel').addEventListener('click', () => { fresh(); renderEditor(); });
    initList();
    draft = firstDraft();
    base = key(draft);
    ready = true;
  }

  function addOrUpdate(asNew) {
    const errors = checkMatte(draft, { sorte: liste().sorte }).filter((m) => m.level === 'error');
    if (errors.length) { toast(errors[0].text, 6000); return false; }
    const l = liste();
    const editing = Boolean(editingId) && !asNew;
    if (!editing && l.matten.length >= LIMITS.positionen) { toast(`Eine Liste hat höchstens ${LIMITS.positionen} Positionen.`); return false; }
    const id = editing ? editingId : newId();
    const pos = draft.pos || (editing ? (l.matten.find((m) => m.id === id) || {}).pos : null) || nextMattePos(l);
    const m = sanitizeMatte({ ...draft, id, pos }, l.matten.length);
    if (l.matten.some((x) => x.pos === m.pos && x.id !== id)) toast(`Pos. ${m.pos} gibt es schon – «Neu nummerieren» räumt auf.`);
    changeModel(() => {
      const list = liste().matten;
      const i = list.findIndex((x) => x.id === id);
      if (editing && i >= 0) list[i] = m; else list.push(m);
    });
    fresh(m);
    renderEditor();
    const row = document.querySelector(`#matTable tr[data-id="${id}"]`);
    if (row) { flash([row]); row.scrollIntoView({ block: 'nearest' }); }
    return true;
  }

  function editMat(id) {
    const m = liste().matten.find((x) => x.id === id);
    if (!m) return;
    draft = clone(m);
    editingId = id;
    base = key(draft);
    renderEditor();
    document.querySelectorAll('#matTable tr[data-id]').forEach((tr) => tr.classList.toggle('row-sel', tr.dataset.id === id));
    if (window.matchMedia('(max-width: 980px)').matches) $('matCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- Liste ----------
  function renderList() {
    if (!ready) return;
    const l = liste();
    const rs = revState();
    const n = l.matten.length;
    const rows = l.matten.map((m, i) => {
      const f = matteFigures(m);
      const mark = rs.marks.get(m.id);
      const issues = checkMatte(m, { sorte: l.sorte }).filter((x) => x.level !== 'hint');
      const typ = m.art === 'liste'
        ? `<span class="mat-typ">Listenmatte</span><small>Ø ${m.laengs.ds}/${m.laengs.e} · Ø ${m.quer.ds}/${m.quer.e}</small>`
        : `<span class="mat-typ">${esc(m.typ || 'Lagermatte')}</span>${f.cut ? '<small>Zuschnitt</small>' : ''}`;
      return `<tr data-id="${m.id}"${m.id === editingId ? ' class="row-sel"' : ''}>`
        + `<td class="pos">${m.pos}${mark ? `<span class="rev-badge" title="geändert oder neu in rev. ${esc(mark)}">${revMarkSvg(mark, { size: 15 })}</span>` : ''}${issues.length ? ` <span class="warn-dot" title="${esc(issues.map((x) => x.text).join('\n'))}">!</span>` : ''}</td>`
        + `<td><input type="text" inputmode="numeric" class="cell-stk" value="${m.stk}" aria-label="Stückzahl Pos. ${m.pos}"></td>`
        + `<td class="mat-typ-cell">${typ}</td>`
        + `<td class="num">${mText(m.L)}</td><td class="num">${mText(m.B)}</td><td class="num">${fixed(f.kgStk, 2)}</td><td class="num">${fixed(f.kgTotal, 2)}</td>`
        + `<td class="mat-mini" title="${esc(matteText(m))}">${matteSvg(m, { width: 150, height: 64, small: true, fixedSize: false })}</td>`
        + `<td><input type="text" class="cell-bem" value="${esc(m.bemerkung)}" aria-label="Bemerkung Pos. ${m.pos}"${m.bemerkung ? ` title="${esc(m.bemerkung)}"` : ''}></td>`
        + `<td class="tools"><button type="button" class="icon" data-act="up" title="nach oben" aria-label="Pos. ${m.pos} nach oben"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="icon" data-act="down" title="nach unten" aria-label="Pos. ${m.pos} nach unten"${i === n - 1 ? ' disabled' : ''}>↓</button><button type="button" class="icon" data-act="dup" title="Duplizieren" aria-label="Pos. ${m.pos} duplizieren">⧉</button><button type="button" class="icon" data-act="edit" title="Bearbeiten" aria-label="Pos. ${m.pos} bearbeiten">✎</button><button type="button" class="icon del" data-act="del" title="Löschen" aria-label="Pos. ${m.pos} löschen">✕</button></td></tr>`;
    });
    $('matTable').innerHTML = '<thead><tr><th>Pos.</th><th>Stk.</th><th>Typ</th><th class="num">Länge<br>m</th><th class="num">Breite<br>m</th><th class="num">kg<br>je Stk.</th><th class="num">kg<br>total</th><th>Skizze</th><th>Bemerkung</th><th></th></tr></thead>'
      + `<tbody>${rows.join('') || '<tr><td colspan="10" class="empty">Noch keine Matten – links Lagermatte oder Listenmatte wählen, Stückzahl eingeben, «Hinzufügen».</td></tr>'}</tbody>`;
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
        const v = evalExpr(event.target.value);
        if (!Number.isFinite(v) || v === null || v < 0) { event.target.value = m.stk; return; }
        changeModel(() => { m.stk = Math.min(LIMITS.stk, Math.round(v)); if (editingId === m.id) draft.stk = m.stk; });
      } else if (event.target.classList.contains('cell-bem')) {
        changeModel(() => { m.bemerkung = event.target.value.slice(0, 200); if (editingId === m.id) draft.bemerkung = m.bemerkung; });
      }
      if (editingId === m.id) renderEditor();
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
    const rows = s.lager.map((r) => `<tr><td>${esc(r.typ)}</td><td class="num">${r.stk}</td><td class="num muted">${r.zuschnitt ? `${r.ganz} ganz, ${r.zuschnitt} Zuschnitt` : ''}</td><td class="num">${fixed(r.m2, 2)}</td><td class="num">${fixed(r.kg, 2)}</td></tr>`);
    if (s.liste.stk) rows.push(`<tr><td>Listenmatten</td><td class="num">${s.liste.stk}</td><td></td><td class="num">${fixed(s.liste.m2, 2)}</td><td class="num">${fixed(s.liste.kg, 2)}</td></tr>`);
    $('matSummary').innerHTML = `<table class="sum-table mat-sum"><thead><tr><th>Typ</th><th class="num">Stück</th><th></th><th class="num">Fläche m²</th><th class="num">Gewicht kg</th></tr></thead>`
      + `<tbody>${rows.join('') || '<tr><td colspan="5" class="empty">–</td></tr>'}</tbody>`
      + `<tfoot><tr><td colspan="4">Total Lagermatten</td><td class="num">${fixed(s.lagerKg, 2)} kg</td></tr>${s.liste.stk ? `<tr><td colspan="4">Total Listenmatten</td><td class="num">${fixed(s.listeKg, 2)} kg</td></tr>` : ''}</tfoot></table>`
      + `<p class="sum-total"><span>Anzahl Positionen <b>${s.anzahl}</b></span><span>Gesamttotal <b>${fixed(s.totalKg, 2)} kg</b></span><span class="muted">Stahlsorte ${esc(liste().sorte)}</span></p>`;
  }

  return {
    init,
    renderEditor,
    renderList,
    renderSummary,
    addOrUpdate,
    dirty,
    reset() { draft = firstDraft(); editingId = null; base = key(draft); renderEditor(); },
  };
}
