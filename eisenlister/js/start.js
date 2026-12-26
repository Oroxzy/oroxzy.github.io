// Startseite «Projekte»: alle Projekte im Browser und im Team-Ordner in einer Tabelle – suchen, öffnen, anheften,
// archivieren, in den Papierkorb, Sicherung als .zip, mehrere Dateien importieren oder hineinziehen.
// Die Seite liegt über dem Editor (body.start-mode); das offene Projekt bleibt darunter geladen.
// Was den Zustand der App braucht (Öffnen, Sperren, Bibliothek im Speicher), kommt über deps aus app.js.
import { buildRows, search, filterRows, chipCounts, sortRows, groupRows, dateText, weightText, archiveSuggestions, defaultDir, ARCHIVE_AFTER_DAYS, ARCHIVE_IDLE_DAYS, PINNED_MAX } from './overview.js';
import { parseTermin, terminBezug, terminText, terminLang, terminVorbei, datumKurz } from './termin.js';
import { getAnsicht, setAnsicht, setAnsichtMany, mergeAnsicht, listTrash, restoreProject, deleteFromTrash, purgeTrash, duplicateModel, makeRecord, copyModel, addToTrash, draftPending, pKey, tKey, TRASH_DAYS } from './library.js';
import { kvGet, kvSet, kvList } from './storage.js';
import { sanitizeModel } from './model.js';
import { backupEntries, backupName, backupMarks, backupTrashDates, inTrashDir, contentKey, planImport, importSummary, importKind, BACKUP_INFO } from './backup.js';
import { writeZip, readZip, text as zipText } from './zip.js';
import { lockActive } from './folder.js';

const SHOWN = 100; // Zeilen auf einmal
const CHIPS_FROM = 8; // Filter und Sortierknöpfe erst ab so vielen Projekten
const REMIND_DAYS = 14; // Sicherung: erinnern, wenn älter und seither etwas geändert
const DAY = 24 * 60 * 60 * 1000;
const BATCH = 10;
const CHIP_NAMES = { aktiv: 'Aktiv', termin: 'Termin bald', browser: 'Nur im Browser', archiv: 'Archiv' };

const WHY = {
  fehler: (s) => `nicht lesbar${s.error ? ` (${s.error})` : ''}`,
  aelter: () => 'im Browser liegt ein neuerer Stand – übersprungen',
  ordner: () => 'im Team-Ordner liegt ein gleich alter oder neuerer Stand – übersprungen',
  kopie: () => 'anderer Stand ohne Datum – als Kopie angelegt',
  offen: () => 'gerade offen (hier oder in einem anderen Tab) – nicht ersetzt',
  profil: () => 'ein Profil – nicht übernommen (Knopf «Profil übernehmen» unten)',
  abgebrochen: () => 'abgebrochen',
};

export function createStartUi(d) {
  const $ = (id) => document.getElementById(id);
  const esc = d.esc;
  const ui = {
    open: false,
    query: '',
    chip: 'aktiv',
    sortKey: 'geaendert',
    sortDir: null,
    ansicht: {},
    trash: [],
    view: 'list', // list | trash
    shown: SHOWN,
    sel: -1, // markierte Zeile (Index in visible); bei laufender Suche von selbst der erste Treffer
    selKey: null, // mit Pfeiltasten oder Klick gewählte Zeile: die Marke bleibt beim Neuaufbau auf diesem Projekt
    visible: [], // angezeigte Zeilen in der Reihenfolge der Tabelle
    rows: [],
    sicherung: null,
    busy: null, // laufender Import { cancel }
    menu: null, // offenes Aktionsmenü { key, el }
    dirty: false,
    purged: false,
    usage: '',
    expanded: new Set(), // Zeilen (key) mit aufgeklappten Listen
  };

  const rowByKey = (key) => ui.visible.find((r) => r.key === key) || ui.rows.find((r) => r.key === key);
  const rowTitle = (r) => r.objekt || r.titel || 'Ohne Namen';
  const hrefFor = (r) => (r.key.startsWith('lib:') ? `#p/${encodeURIComponent(r.id)}` : `#f/${encodeURIComponent(r.ordner.key)}/${String(r.pfad).split('/').map(encodeURIComponent).join('/')}`);
  const fullTime = (ms) => (ms ? new Date(ms).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }) : '');

  // ---------- Zeichnen ----------
  // Neu zeichnen und den Fokus auf denselben Knopf zurücksetzen (sonst fällt er auf <body>, und das nächste Enter
  // trifft etwas anderes)
  function render() {
    if (!ui.open) return;
    if (ui.menu) { ui.dirty = true; return; } // offenes Menü nicht unter der Hand ersetzen
    const spot = focusSpot();
    draw();
    refocus(spot);
  }

  const FOCUS_ATTRS = ['data-sort', 'data-sortsel', 'data-chip', 'data-menu', 'data-expand', 'data-open-list', 'data-more', 'data-act', 'data-restore', 'data-purge'];
  const FOCUS_BOXES = ['startBar', 'startBody', 'startFoot', 'startWarn', 'startSuggest'];
  function focusSpot() {
    const a = document.activeElement;
    if (!a || a === document.body || a === $('startSearch') || !$('startView').contains(a)) return null;
    const box = FOCUS_BOXES.find((id) => $(id).contains(a));
    if (!box) return null;
    for (const attr of FOCUS_ATTRS) if (a.hasAttribute(attr)) return { box, sel: `[${attr}="${CSS.escape(a.getAttribute(attr))}"]` };
    const tr = a.closest('tr[data-key]');
    if (tr && a.matches('a.st-title')) return { box, sel: `tr[data-key="${CSS.escape(tr.dataset.key)}"] a.st-title` };
    return { box, sel: null };
  }
  function refocus(spot) {
    if (!spot) return;
    const a = document.activeElement;
    if (a && a !== document.body && $('startView').contains(a)) return; // nicht ersetzt
    const el = (spot.sel && $(spot.box).querySelector(spot.sel))
      || $('startBody').querySelector('[data-restore], a.st-title, [data-act="back"], button');
    if (el) el.focus({ preventScroll: true });
  }

  // Ansage für Screenreader (Trefferzahl, gewählte Zeile); nur bei neuem Text
  function say(text) {
    const el = $('startStatus');
    if (el && el.textContent !== text) el.textContent = text;
  }

  function draw() {
    ui.dirty = false;
    renderContinue();
    if (ui.view === 'trash') { renderTrash(); return; }
    const now = Date.now();
    const all = buildRows({ library: d.library(), folders: d.folders(), ansicht: ui.ansicht, current: d.current().id, now, links: d.links ? d.links() : null });
    ui.rows = all;
    const q = ui.query.trim();
    const found = search(all, q);
    const counts = chipCounts(found, { suche: Boolean(q), now });
    if (ui.chip !== 'aktiv' && !counts[ui.chip]) ui.chip = 'aktiv';
    // Spalte «Termin» nur, wenn ein Projekt einen erkannten Liefertermin hat
    const withTermin = all.some((r) => r.termin);
    if (ui.sortKey === 'termin' && !withTermin) { ui.sortKey = 'geaendert'; ui.sortDir = null; }
    const list = sortRows(filterRows(found, ui.chip, { suche: Boolean(q), now }), ui.sortKey, ui.sortDir);
    const many = all.length >= CHIPS_FROM;
    renderWarn(all);
    renderSuggest(q || ui.chip !== 'aktiv' ? [] : archiveSuggestions(all, now));
    // Leiste auch, solange ein Filter gilt (sonst fehlen Projekte ohne Hinweis und ohne Weg zurück)
    renderBar(counts, many || counts.archiv > 0 || ui.chip !== 'aktiv', { searching: Boolean(q), sort: many, withTermin });
    renderFoot();
    const filtered = ui.chip !== 'aktiv' ? ` (Filter «${CHIP_NAMES[ui.chip]}»)` : '';
    say(q ? (list.length ? `${list.length} von ${all.length} Projekten gefunden${filtered}.` : `Nichts gefunden für «${q}»${filtered}.`) : filtered ? `${list.length} ${list.length === 1 ? 'Projekt' : 'Projekte'}${filtered}.` : '');
    const body = $('startBody');
    if (!all.length) {
      ui.visible = [];
      body.innerHTML = `<div class="st-empty"><p><b>Noch keine Projekte.</b> Neue beginnen, eigene Dateien öffnen oder das Beispiel ansehen.</p>`
        + '<p class="st-empty-actions"><button type="button" class="primary" data-act="new">Neues Projekt</button><button type="button" data-act="open">Dateien öffnen …</button><button type="button" data-act="example">Beispiel ansehen</button></p>'
        + `<p class="muted">Tipp: Dateien (.eisenliste, Sicherung .zip)${d.canFolders() ? ' oder einen Ordner' : ''} hierher ziehen.</p></div>`;
      return;
    }
    if (!list.length) {
      ui.visible = [];
      body.innerHTML = `<p class="st-none">${q ? `Nichts gefunden für «${esc(q)}».` : 'Keine Projekte in dieser Auswahl.'}${ui.chip !== 'aktiv' ? ' <button type="button" class="linkish" data-chip="aktiv">Alle aktiven zeigen</button>' : ''}</p>`;
      return;
    }
    const byTime = ui.sortKey === 'geaendert' && (ui.sortDir || 'desc') === 'desc';
    const groups = byTime ? groupRows(list) : [{ titel: '', rows: list }];
    const sortTh = (key, label, cls = '') => {
      const on = ui.sortKey === key;
      const dir = on ? (ui.sortDir || defaultDir(key)) : '';
      const aria = on ? ` aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : '';
      const arrow = on ? (dir === 'asc' ? ' ▴' : ' ▾') : '';
      return many ? `<th scope="col" class="${cls}"${aria}><button type="button" class="st-sort" data-sort="${key}">${label}${arrow}</button></th>` : `<th scope="col" class="${cls}">${label}</th>`;
    };
    const cols = withTermin ? 7 : 6;
    let html = `<table class="start-table" aria-label="Projekte"><thead><tr>${sortTh('objekt', 'Objekt', 'st-c-main')}<th scope="col" class="num st-c-n">Listen</th>${withTermin ? sortTh('termin', 'Termin', 'st-c-termin') : ''}${sortTh('kg', 'Gewicht', 'num st-c-kg')}${sortTh('geaendert', 'Geändert', 'st-c-time')}<th scope="col" class="st-c-ort">Ort</th><th scope="col" class="st-c-act"><span class="visually-hidden">Aktionen</span></th></tr></thead>`;
    ui.visible = [];
    let left = ui.shown;
    for (const g of groups) {
      if (left <= 0) break;
      const rows = g.rows.slice(0, left);
      left -= rows.length;
      html += '<tbody>';
      if (g.titel) html += `<tr class="st-group"><th colspan="${cols}" scope="rowgroup">${esc(g.titel)}</th></tr>`;
      for (const r of rows) {
        html += rowHtml(r, { grouped: byTime, withTermin, now });
        if (ui.expanded.has(r.key) && r.listen.length) html += listsHtml(r, cols, now);
        ui.visible.push(r);
      }
      html += '</tbody>';
    }
    html += '</table>';
    const rest = list.length - ui.visible.length;
    if (rest > 0) html += `<p class="st-more"><button type="button" data-more>${rest === 1 ? '1 weiteres Projekt' : `${rest} weitere Projekte`} zeigen</button>${q ? '' : ' <span class="muted">oder oben suchen</span>'}</p>`;
    body.innerHTML = html;
    // die gewählte Zeile bleibt dasselbe Projekt (ein anderer Tab, der Team-Ordner oder die Ordnung stellt um)
    if (ui.selKey) {
      ui.sel = ui.visible.findIndex((r) => r.key === ui.selKey);
      if (ui.sel < 0) ui.selKey = null;
    }
    if (ui.sel >= ui.visible.length) ui.sel = ui.visible.length - 1;
    markSel(false);
  }

  function rowHtml(r, { grouped, withTermin = false, now = Date.now() }) {
    const badges = [];
    if (r.offen) badges.push('<span class="st-badge on">offen</span>');
    if (r.angeheftet && !grouped) badges.push('<span class="st-badge">angeheftet</span>');
    if (r.archiviert) badges.push('<span class="st-badge">Archiv</span>');
    if (r.konflikt) badges.push(`<span class="st-badge warn" title="Dieselbe interne Kennung wie «${esc(r.konflikt)}» – vermutlich eine Konfliktkopie (OneDrive) oder eine kopierte Datei. Archiv und Anheften gelten hier nicht.">Konfliktkopie?</span>`);
    if (lockActive(r.lock, d.hintTab())) badges.push(`<span class="st-badge warn" title="Hat das Projekt seit ${esc(fullTime(Date.parse(r.lock.seit)))} offen">offen bei ${esc(r.lock.von || 'jemandem')}</span>`);
    if (r.fehler) badges.push(`<span class="st-badge warn" title="${esc(r.fehler)}">nicht lesbar</span>`);
    if (r.nachAbgabe) badges.push('<span class="st-badge warn" title="Eine abgegebene Liste wurde seither geändert, ohne Revision">nach Abgabe geändert</span>');
    let sub;
    if (r.treffer.length) {
      // jeder Treffer öffnet das Projekt gleich mit dieser Liste
      const names = r.treffer.slice(0, 3).map((l) => `<button type="button" class="linkish st-hit-list" data-open-list="${esc(r.key)}|${l.i}" title="Projekt mit dieser Liste öffnen">${esc([l.nr, l.bauteil || l.plan].filter(Boolean).join(' ') || `Liste ${l.i + 1}`)}</button>`);
      sub = `<span class="st-hit">Treffer: ${names.join(' · ')}${r.treffer.length > 3 ? ` · +${r.treffer.length - 3}` : ''}</span>`;
    } else {
      const parts = [...new Set(r.listen.map((l) => l.bauteil).filter(Boolean))];
      const bt = parts.slice(0, 3).join(', ') + (parts.length > 3 ? ` +${parts.length - 3}` : '');
      const plans = [...new Set(r.listen.map((l) => l.plan).filter(Boolean))];
      sub = esc([bt, plans.length ? `Plan ${plans.slice(0, 2).join(', ')}${plans.length > 2 ? ' …' : ''}` : '', r.unternehmer].filter(Boolean).join(' · '));
    }
    let ort;
    if (r.ort === 'ordner') ort = `<span title="${esc(`${r.ordner.name}/${r.pfad}`)}">Ordner «${esc(r.ordner.name)}»</span>`;
    else if (r.ort === 'datei') ort = 'Datei';
    else ort = '<span class="st-only" title="Liegt in keiner Datei – geht verloren, wenn der Browser-Speicher gelöscht wird">⚠ nur im Browser</span>';
    if (r.lokalGeaendert) ort += '<small class="st-local">Änderungen im Browser</small>';
    const time = r.geaendert ? `<span title="${esc(fullTime(r.geaendert))}">${dateText(r.geaendert)}</span>` : '–';
    const acts = ['Öffnen in neuem Tab', 'Kopie', 'Vorlage', ...(r.zweit ? [] : ['Anheften', 'Archiv']), ...(r.key.startsWith('lib:') ? ['Papierkorb'] : [])];
    const act = r.fehler ? '' : `<button type="button" class="st-act" data-menu="${esc(r.key)}" aria-haspopup="menu" aria-label="Aktionen für ${esc(rowTitle(r))}" title="${acts.join(', ')}">⋯</button>`;
    const title = r.fehler ? `<span class="st-title">${esc(r.titel)}</span>` : `<a class="st-title" href="${esc(hrefFor(r))}">${esc(rowTitle(r))}</a>`;
    const open = ui.expanded.has(r.key);
    const expand = r.fehler || r.nListen < 2 ? '' : `<button type="button" class="st-expand" data-expand="${esc(r.key)}" aria-expanded="${open}" aria-label="Listen von ${esc(rowTitle(r))} ${open ? 'ausblenden' : 'zeigen'}" title="${open ? 'Listen ausblenden' : 'Listen zeigen: Status, Termin, Gewicht'}">${open ? '▾' : '▸'}</button>`;
    // Listen: Anzahl, darunter der Stand («3 abgegeben», «✓ alle abgegeben»)
    let ab = '';
    if (r.nAb) ab = r.nAb === r.nListen ? `<small class="st-ab all" title="Alle Listen abgegeben">✓ ${r.nListen === 1 ? 'abgegeben' : 'alle abgegeben'}</small>` : `<small class="st-ab" title="${r.nAb} von ${r.nListen} Listen abgegeben">${r.nAb} abgegeben</small>`;
    let termin = '';
    if (withTermin) {
      const t = r.termin;
      const l = t ? r.listen[r.terminListe] : null;
      termin = `<td class="st-c-termin${t ? '' : ' st-none'}">${t ? `<span class="${terminVorbei(t, now) ? 'st-late' : ''}" title="${esc(`Liefertermin ${terminLang(t)}${l ? ` – ${[l.nr, l.bauteil].filter(Boolean).join(' ')}` : ''}`)}">${esc(terminText(t, now))}</span>` : ''}</td>`;
    }
    return `<tr data-key="${esc(r.key)}" class="${r.offen ? 'is-open' : ''}${r.archiviert ? ' is-arch' : ''}${open ? ' is-expanded' : ''}"><td class="st-c-main">${expand}${title}${badges.length ? ` ${badges.join(' ')}` : ''}${sub ? `<div class="st-sub">${sub}</div>` : ''}</td>`
      + `<td class="num st-c-n">${r.fehler ? '–' : `${r.nListen}<span class="st-unit"> ${r.nListen === 1 ? 'Liste' : 'Listen'}</span>${ab}`}</td>${termin}<td class="num st-c-kg${r.fehler || !r.kg ? ' st-none' : ''}">${r.fehler ? '–' : weightText(r.kg)}</td>`
      + `<td class="st-c-time">${time}${r.von ? ` <span class="st-von">${esc(r.von)}</span>` : ''}</td><td class="st-c-ort">${ort}</td><td class="st-c-act">${act}</td></tr>`;
  }

  // Listen eines Projekts (aufgeklappt): Nr. · Bauteil · rev. · Status · Termin · Gewicht; Klick öffnet die Liste
  function listsHtml(r, cols, now) {
    const items = r.listen.map((l, i) => {
      const ab = l.status === 'abgegeben';
      const t = ab ? null : parseTermin(l.termin, now, terminBezug(l.datum));
      const st = ab
        ? `<span class="st-l-st on${l.nachAbgabe ? ' changed' : ''}" title="${l.nachAbgabe ? 'Abgegeben, seither geändert (ohne Revision)' : 'Abgegeben'}">✓ ${esc(datumKurz(l.ab, now) || 'abgegeben')}${l.nachAbgabe ? ' Δ<span class="visually-hidden"> seither geändert</span>' : ''}</span>`
        : '<span class="st-l-st">in Arbeit</span>';
      const term = t ? `<span class="st-l-termin${terminVorbei(t, now) ? ' st-late' : ''}" title="Liefertermin ${esc(terminLang(t))}">${esc(terminText(t, now))}</span>` : `<span class="st-l-termin muted">${ab ? '' : esc(l.termin || '')}</span>`;
      return `<li><button type="button" class="st-list-row" data-open-list="${esc(r.key)}|${i}" title="Projekt mit dieser Liste öffnen"><span class="st-l-nr">${esc(l.nr || `Liste ${i + 1}`)}</span><span class="st-l-bt">${esc(l.bauteil || '–')}${l.art === 'matten' ? ' <small class="list-art">Matten</small>' : ''}</span><span class="st-l-rev">${l.rev ? `rev. ${esc(l.rev)}` : ''}</span>${st}${term}<span class="st-l-kg">${weightText(l.kg)}</span></button></li>`;
    });
    return `<tr class="st-lists"><td colspan="${cols}"><ul class="st-lists-ul" aria-label="Listen von ${esc(rowTitle(r))}">${items.join('')}</ul></td></tr>`;
  }

  // Band «N Projekte sind ganz abgegeben und lange unverändert – archivieren?»
  function renderSuggest(rows) {
    const el = $('startSuggest');
    ui.suggest = rows;
    el.hidden = !rows.length;
    if (!rows.length) return;
    const names = rows.slice(0, 8).map(rowTitle).join(', ') + (rows.length > 8 ? ' …' : '');
    const months = Math.round(ARCHIVE_AFTER_DAYS / 30.5);
    const years = Math.round(ARCHIVE_IDLE_DAYS / 365);
    const idle = years === 1 ? 'einem Jahr' : `${years} Jahren`;
    // ganz abgegeben und lange unverändert – oder (gleich welcher Status) sehr lange unverändert
    const issued = rows.filter((r) => r.nListen > 0 && r.nAb === r.nListen).length;
    const why = issued === rows.length ? `ganz abgegeben und seit über ${months} Monaten unverändert`
      : issued ? `lange unverändert: ${issued} ganz abgegeben und seit über ${months} Monaten, ${rows.length - issued} seit über ${idle}`
        : `seit über ${idle} unverändert`;
    el.innerHTML = `<span title="${esc(names)}">${rows.length === 1 ? `«${esc(rowTitle(rows[0]))}» ist` : `${rows.length} Projekte sind`} ${why} – archivieren? Archivierte Projekte findet die Suche weiterhin.</span> <button type="button" data-act="suggest-archive">Archivieren</button> <button type="button" class="linkish" data-act="suggest-quiet">Nicht mehr fragen</button>`;
  }

  async function archiveSuggested(quiet) {
    const rows = ui.suggest || [];
    const ids = rows.map((r) => r.id);
    if (!ids.length) return;
    ui.ansicht = await setAnsichtMany(ids, quiet ? { still: true } : { archiviert: true });
    d.broadcast({ type: 'ansicht' });
    render();
    if (quiet) return;
    d.toast(`${ids.length === 1 ? '1 Projekt' : `${ids.length} Projekte`} archiviert.`, 8000, { action: { label: 'Rückgängig', run: async () => { ui.ansicht = await setAnsichtMany(ids, { archiviert: false }); d.broadcast({ type: 'ansicht' }); render(); } } });
  }

  // «Weiter mit»: das offene Projekt; in einem neuen Tab (Übersicht vorne, noch nichts geladen) das zuletzt geöffnete
  const continueTarget = () => { const cur = d.current(); return cur.hasContent ? cur : (d.candidate && d.candidate()) || null; };
  function renderContinue() {
    const t = continueTarget();
    const b = $('startContinue');
    b.hidden = !t;
    if (t) $('startContinueTitle').textContent = `«${t.titel}»`;
  }
  // Weiter mit: immer der Stand im Browser (wie beim Neuladen) – über die Ordner-Zeile bräuchte es die Erlaubnis für
  // den Ordner, die Esc nicht holen kann; die Datei-Verknüpfung stellt das Öffnen selbst her
  function continueWork() {
    const cur = d.current();
    const c = !cur.hasContent && d.candidate ? d.candidate() : null;
    if (!c) { leave(); return; }
    openRow({ key: `lib:${c.id}`, id: c.id, objekt: c.titel });
  }

  // Projekte, deren Stand in keiner Datei und in keiner Sicherung liegt: nicht als Datei gesichert (nur im Browser oder
  // Änderungen im Browser) und seit der letzten Sicherung geändert bzw. darin nicht enthalten
  function notBackedUp(all) {
    const s = ui.sicherung;
    const ids = s && s.ids && typeof s.ids === 'object' ? s.ids : null;
    return all.filter((r) => {
      if (!r.lib || !(r.ort === 'browser' || r.lokalGeaendert)) return false;
      if (!s) return true;
      const t = r.lib.geaendert || 0;
      if (!ids) return t > s.am; // Sicherung aus einer älteren Fassung (ohne Liste)
      return !Object.prototype.hasOwnProperty.call(ids, r.id) || t > ids[r.id]; // nicht «in»: «constructor» stünde immer drin (G-1)
    }).length;
  }

  function renderWarn(all) {
    const el = $('startWarn');
    const n = notBackedUp(all);
    const due = !ui.sicherung || Date.now() - ui.sicherung.am > REMIND_DAYS * DAY;
    el.hidden = !(n && due);
    if (el.hidden) return;
    // nur bei neuem Text schreiben (role="status": sonst übertönte es bei jedem Buchstaben die Trefferzahl)
    const html = `<span>⚠ ${n === 1 ? '1 Projekt liegt' : `${n} Projekte liegen`} nur in diesem Browser, in keiner Datei und keiner Sicherung. Der Browser-Speicher ist keine sichere Ablage${ui.sicherung ? ` – letzte Sicherung ${dateText(ui.sicherung.am)}` : ''}.</span> <button type="button" data-act="backup">Sicherung herunterladen (.zip)</button>`;
    if (ui.warnHtml !== html || !el.firstChild) { ui.warnHtml = html; el.innerHTML = html; }
  }

  // sort: Auswahl «Ordnen» (nur am Handy sichtbar, wo der Tabellenkopf mit den Sortierknöpfen fehlt)
  function renderBar(counts, show, { searching = false, sort = false, withTermin = false } = {}) {
    const bar = $('startBar');
    bar.hidden = !show;
    if (!show) return;
    const chip = (key, label, title = '') => `<button type="button" class="st-chip" data-chip="${key}" aria-pressed="${ui.chip === key}"${title ? ` title="${title}"` : ''}>${label} <span class="st-count">${counts[key]}</span></button>`;
    const opts = [['geaendert', 'zuletzt geändert'], ['objekt', 'Objekt A–Z'], ['kg', 'Gewicht'], ...(withTermin ? [['termin', 'Liefertermin']] : [])];
    const select = sort ? `<label class="st-sortsel">Ordnen <select data-sortsel="1">${opts.map(([k, l]) => `<option value="${k}"${ui.sortKey === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
    bar.innerHTML = `${chip('aktiv', searching ? 'Treffer' : 'Aktiv')}${counts.termin ? chip('termin', 'Termin bald', 'Eine noch nicht abgegebene Liste ist in den nächsten 7 Tagen fällig oder schon überfällig') : ''}${counts.browser ? chip('browser', 'Nur im Browser') : ''}${counts.archiv ? chip('archiv', 'Archiv') : ''}${select}`;
  }

  function renderFoot() {
    const n = ui.trash.length;
    const where = d.folders().length ? 'Projekte in diesem Browser und im Team-Ordner' : 'Projekte in diesem Browser';
    const last = ui.sicherung ? `letzte Sicherung ${dateText(ui.sicherung.am)}` : 'noch keine Sicherung';
    $('startFoot').innerHTML = `${where} · <button type="button" class="linkish" data-act="trash">Papierkorb${n ? ` (${n})` : ''}</button> · ${last}: <button type="button" class="linkish" data-act="backup">Sicherung herunterladen (.zip)</button>${ui.usage ? ` · ${esc(ui.usage)}` : ''}`;
  }

  function renderTrash() {
    $('startWarn').hidden = true;
    $('startSuggest').hidden = true;
    $('startBar').hidden = true;
    renderFoot();
    const items = ui.trash;
    let html = `<div class="st-trash-head"><button type="button" data-act="back">← Projekte</button><h3>Papierkorb</h3></div><p class="muted st-trash-note">Was als Datei gespeichert ist, wird nach ${TRASH_DAYS} Tagen gelöscht. Was nur in diesem Browser lag, bleibt hier, bis du es endgültig löschst.</p>`;
    if (!items.length) html += '<p class="st-none">Der Papierkorb ist leer.</p>';
    else {
      html += '<table class="start-table st-trash" aria-label="Papierkorb"><thead><tr><th scope="col" class="st-c-main">Objekt</th><th scope="col" class="num st-c-kg">Gewicht</th><th scope="col" class="st-c-time">Gelöscht</th><th scope="col" class="st-c-ort">Ort</th><th scope="col" class="st-c-act"><span class="visually-hidden">Aktionen</span></th></tr></thead><tbody>';
      for (const t of items) {
        const only = !t.gesichert && t.quelle === 'browser';
        html += `<tr data-trash="${esc(t.id)}"><td class="st-c-main"><span class="st-title">${esc(t.objekt || t.titel)}</span></td><td class="num st-c-kg">${weightText(t.kg)}</td><td class="st-c-time"><span title="${esc(fullTime(t.am))}">${dateText(t.am)}</span></td>`
          + `<td class="st-c-ort">${only ? '<span class="st-only">⚠ nur im Browser</span>' : t.gesichert ? 'Datei' : 'Datei <small class="st-local">Änderungen im Browser</small>'}</td>`
          + `<td class="st-c-act st-trash-act"><button type="button" data-restore="${esc(t.id)}" aria-label="${esc(t.objekt || t.titel)} wiederherstellen">Wiederherstellen</button><button type="button" class="st-del" data-purge="${esc(t.id)}" aria-label="${esc(t.objekt || t.titel)} endgültig löschen">Endgültig löschen</button></td></tr>`;
      }
      html += '</tbody></table>';
    }
    ui.visible = [];
    $('startBody').innerHTML = html;
  }

  // ---------- Auswahl mit der Tastatur ----------
  function markSel(scroll = true) {
    const body = $('startBody');
    body.querySelectorAll('tr.sel').forEach((tr) => tr.classList.remove('sel'));
    const r = ui.visible[ui.sel];
    if (!r) return;
    const tr = body.querySelector(`tr[data-key="${CSS.escape(r.key)}"]`);
    if (!tr) return;
    tr.classList.add('sel');
    if (scroll) tr.scrollIntoView({ block: 'nearest' });
    // Entf wirkt nur ausserhalb des Suchfelds
    if (scroll) say(`«${rowTitle(r)}» gewählt – Enter öffnet${r.key.startsWith('lib:') && document.activeElement !== $('startSearch') ? ', Entf legt in den Papierkorb' : ''}.`);
  }

  function pick(i) {
    ui.sel = i;
    ui.selKey = ui.visible[i] ? ui.visible[i].key : null;
  }

  // ---------- Öffnen und Aktionen ----------
  // listIndex: gleich diese Liste zeigen (aufgeklappte Listen, Suchtreffer)
  // Solange ein Öffnen läuft (langsame Datei im Team-Ordner, Rückfragen), kein zweites – sonst wechselte das Projekt
  // später unter der Hand, und Getipptes landete im falschen
  async function openRow(r, { listIndex = null } = {}) {
    if (!r || r.fehler) return;
    if (ui.opening) { d.toast(`«${ui.opening}» wird noch geöffnet …`, 2500); return; }
    closeMenu();
    if (r.offen) {
      if (listIndex !== null) await d.openList(listIndex);
      leave();
      return;
    }
    ui.opening = rowTitle(r);
    const slow = setTimeout(() => { if (ui.opening && !ui.busy) progress(`«${ui.opening}» wird geöffnet …`); }, 400);
    try {
      await d.openRow(r, { listIndex });
    } finally {
      clearTimeout(slow);
      ui.opening = null;
      if (!ui.busy) progress('');
    }
    // ein archiviertes Projekt kommt beim Öffnen von selbst zurück
    if (r.archiviert && r.id && d.current().id === r.id) {
      ui.ansicht = await setAnsicht(r.id, { archiviert: false });
      d.broadcast({ type: 'ansicht' });
      d.toast(`«${rowTitle(r)}» ist wieder aktiv (aus dem Archiv geholt).`, 5000);
    }
  }

  function closeMenu() {
    if (!ui.menu) return;
    const inside = ui.menu.el.contains(document.activeElement);
    ui.menu.el.remove();
    const btn = $('startBody').querySelector(`[data-menu="${CSS.escape(ui.menu.key)}"]`);
    ui.menu = null;
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      if (inside) btn.focus({ preventScroll: true }); // Fokus nicht auf <body> fallen lassen
    }
    if (ui.dirty) render();
  }

  function openMenu(btnIn) {
    const key = btnIn.dataset.menu;
    if (ui.menu && ui.menu.key === key) { closeMenu(); return; }
    closeMenu();
    const btn = $('startBody').querySelector(`[data-menu="${CSS.escape(key)}"]`);
    const r = rowByKey(key);
    if (!r || !btn) return;
    const lib = r.key.startsWith('lib:');
    const items = [['tab', 'In neuem Tab öffnen'], ['copy', 'Kopie anlegen'], ['tpl', 'Neues Projekt daraus (Vorlage)']];
    if (lib) items.push(['file', 'Als Datei speichern …']);
    if (r.konflikt && r.ort === 'ordner' && !r.fehler) items.push(['merge-copy', 'Ins Original zusammenführen …']);
    if (!r.zweit) {
      items.push(r.angeheftet ? ['unpin', 'Nicht mehr anheften'] : ['pin', 'Anheften']);
      items.push(r.archiviert ? ['unarchive', 'Aus dem Archiv holen'] : ['archive', 'Archivieren']);
    }
    if (lib) items.push(['trash', 'In den Papierkorb']);
    const el = document.createElement('div');
    el.className = 'menu-body st-menu';
    el.setAttribute('role', 'menu');
    el.innerHTML = items.map(([a, label]) => `<button type="button" role="menuitem" data-row-act="${a}"${a === 'trash' ? ' class="st-del"' : ''}>${esc(label)}</button>`).join('')
      + (lib ? '' : '<p class="st-menu-note">Dateien im Team-Ordner löscht Eisenlister nicht (Papierkorb nur für Projekte im Browser).</p>')
      + (r.konflikt && r.ort === 'ordner' ? `<p class="st-menu-note">Vermutlich eine Konfliktkopie von «${esc(r.konflikt)}»: «Ins Original zusammenführen» nimmt ihre Listen dort auf, danach kann sie im Ordner gelöscht werden.${r.zweit ? ' Anheften und Archiv gelten nur beim Original.' : ''}</p>`
        : r.zweit ? '<p class="st-menu-note">Gleiche interne Kennung wie ein anderes Projekt: Anheften und Archiv gelten nur dort.</p>' : '');
    btn.parentNode.appendChild(el);
    btn.setAttribute('aria-expanded', 'true');
    ui.menu = { key, el };
    const first = el.querySelector('button');
    if (first) first.focus();
  }

  async function rowAction(act, r) {
    closeMenu();
    if (!r) return;
    const title = rowTitle(r);
    if (act === 'tab') { window.open(new URL(hrefFor(r), location.href).href, '_blank', 'noopener'); return; }
    if (act === 'copy' || act === 'tpl') {
      const model = await d.modelFor(r);
      if (!model) { d.toast(`«${title}» liess sich nicht lesen.`, 6000); return; }
      const copy = duplicateModel(model, { vorlage: act === 'tpl' });
      if (act === 'tpl') { await d.openNew(copy, `Neues Projekt aus «${title}»: Kopf und Listen übernommen, ohne Positionen.`); return; }
      const id = await d.addProject(copy);
      if (!id) return;
      d.toast(`Kopie «${copy.projekt.objekt}» angelegt (nur im Browser).`, 7000, { action: { label: 'Öffnen', run: () => openRow(ui.rows.find((x) => x.id === id) || { key: `lib:${id}`, id, objekt: copy.projekt.objekt }) } });
      return;
    }
    if (act === 'file') { await d.saveRowFile(r); return; }
    if (act === 'merge-copy') { await d.mergeCopy(r); return; }
    if (['pin', 'unpin', 'archive', 'unarchive'].includes(act)) {
      if (act === 'pin' && ui.rows.filter((x) => x.angeheftet).length >= PINNED_MAX) {
        d.toast(`Höchstens ${PINNED_MAX} Projekte lassen sich anheften – zuerst eines lösen (⋯ → «Nicht mehr anheften»).`, 7000);
        return;
      }
      const patch = { pin: { angeheftet: true }, unpin: { angeheftet: false }, archive: { archiviert: true }, unarchive: { archiviert: false } }[act];
      ui.ansicht = await setAnsicht(r.id, patch);
      d.broadcast({ type: 'ansicht' });
      render();
      if (act === 'archive') d.toast(`«${title}» archiviert${r.ort === 'browser' ? ' – nur ausgeblendet, es liegt weiterhin nur in diesem Browser' : ''}.`, r.ort === 'browser' ? 9000 : 6000, { action: { label: 'Rückgängig', run: async () => { ui.ansicht = await setAnsicht(r.id, { archiviert: false, angeheftet: r.angeheftet }); d.broadcast({ type: 'ansicht' }); render(); } } });
      return;
    }
    if (act === 'trash') await trashRow(r);
  }

  async function trashRow(r) {
    if (!r || !r.key.startsWith('lib:')) {
      if (r && !r.fehler) d.toast('Dateien im Team-Ordner löscht Eisenlister nicht – im Ordner selbst löschen.', 6000);
      return;
    }
    const title = rowTitle(r);
    if (r.ort === 'browser') {
      const choice = await d.askChoice({
        title: 'In den Papierkorb?',
        text: `«${title}» liegt nur in diesem Browser, in keiner Datei. Im Papierkorb bleibt es, bis du es dort endgültig löschst.`,
        choices: [{ value: 'go', label: 'In den Papierkorb', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
      });
      if (choice !== 'go') return;
    }
    if (!(await d.trash(r.id))) return;
    ui.trash = await listTrash();
    render();
    d.toast(`«${title}» liegt im Papierkorb.`, 8000, { action: { label: 'Rückgängig', run: () => restore(r.id) } });
  }

  async function restore(id) {
    const nid = await restoreProject(id);
    ui.trash = await listTrash();
    if (!nid) {
      render();
      // steht es noch im Papierkorb, liess sich nichts schreiben (Speicher voll oder gesperrt)
      d.toast(ui.trash.some((t) => t.id === id) ? 'Nicht wiederhergestellt – der Browser hat nichts gespeichert (Speicher voll oder gesperrt).' : 'Das Projekt liegt nicht mehr im Papierkorb (in einem anderen Tab gelöscht?).', 7000);
      return;
    }
    await d.libraryChanged([nid]);
    render();
    d.toast(nid === id ? 'Wiederhergestellt.' : 'Wiederhergestellt – als Kopie, weil es das Projekt inzwischen wieder gibt.', 5000);
  }

  async function purgeOne(id) {
    const t = ui.trash.find((x) => x.id === id);
    if (!t) return;
    if (!t.gesichert) {
      const choice = await d.askChoice({
        title: 'Endgültig löschen?',
        text: `«${t.objekt || t.titel}» liegt in keiner Datei${t.quelle === 'browser' ? '' : ' mit diesem Stand'}. Endgültig gelöscht lässt es sich nicht mehr zurückholen.`,
        choices: [{ value: 'go', label: 'Endgültig löschen' }, { value: 'cancel', label: 'Abbrechen', primary: true }],
      });
      if (choice !== 'go') return;
    }
    await deleteFromTrash(id);
    ui.trash = await listTrash();
    d.broadcast({ type: 'papierkorb' });
    render();
  }

  // ---------- Sicherung ----------
  async function backup() {
    try {
      await d.flush();
      const recs = (await kvList('p:')).map((x) => x.value).filter((v) => v && v.model);
      const clean = [];
      for (const r of recs) {
        try { clean.push({ ...r, model: sanitizeModel(r.model) }); } catch { /* kaputter Satz: überspringen */ }
      }
      // der Papierkorb kommt mit (Unterordner «Papierkorb/»): dort liegt oft gerade, was nur in diesem Browser war –
      // auch, wenn sonst nichts mehr da ist
      const trash = [];
      for (const { value } of await kvList('t:')) {
        try { if (value && value.rec && value.rec.model) trash.push({ rec: { ...value.rec, model: sanitizeModel(value.rec.model) }, am: value.am || 0 }); } catch { /* kaputt: überspringen */ }
      }
      if (!clean.length && !trash.length) { d.toast('Im Browser liegen keine Projekte, auch nicht im Papierkorb.', 5000); return; }
      const entries = backupEntries(clean, { profile: d.profile(), ansicht: ui.ansicht, von: d.userName(), trash });
      const zip = await writeZip(entries);
      d.download(backupName(), new Blob([zip], { type: 'application/zip' }), 'application/zip');
      // je Projekt der gesicherte Stand (Zeit): daran misst der Hinweis «nur in diesem Browser», was seither dazukam
      const ids = Object.fromEntries(clean.map((r) => [r.model.projekt.id, r.geaendert || 0]));
      ui.sicherung = { am: Date.now(), n: clean.length, ids };
      await kvSet('sicherung', ui.sicherung);
      d.broadcast({ type: 'sicherung' });
      render();
      // eine Position oder Matte, die im Editor noch nicht übernommen ist, steht in keiner Datei (auch im Papierkorb)
      const drafts = [...clean, ...trash.map((t) => t.rec)].filter(draftPending).length;
      const what = clean.length ? `${clean.length === 1 ? '1 Projekt' : `${clean.length} Projekten`}${trash.length ? ` und dem Papierkorb (${trash.length})` : ''}` : `dem Papierkorb (${trash.length})`;
      d.toast(`Sicherung mit ${what} erstellt – bitte im Download-Ordner nachsehen.${drafts ? ` Nicht dabei: ${drafts === 1 ? 'eine Position' : `Positionen in ${drafts} Projekten`}, die im Editor noch nicht übernommen ${drafts === 1 ? 'ist' : 'sind'}.` : ''} Zurückholen: hier «Dateien öffnen …» und die .zip wählen (oder hierher ziehen) – Neueres im Browser bleibt dabei erhalten.`, 12000);
    } catch (error) {
      console.warn(error);
      d.toast('Die Sicherung liess sich nicht erstellen (Browser zu alt oder zu wenig Speicher). Einzelne Projekte lassen sich weiterhin als Datei speichern.', 10000);
    }
  }

  // ---------- Import ----------
  function progress(text, cancel = false) {
    const el = $('startProgress');
    el.hidden = !text;
    if (!text) return;
    el.innerHTML = `<span>${esc(text)}</span>${cancel ? ' <button type="button" class="small" data-act="cancel">Abbrechen</button>' : ''}`;
  }

  // items: [{ file, handle }] aus dem Dateidialog oder vom Hineinziehen
  async function importItems(items) {
    if (!items || !items.length) return;
    if (ui.busy) { d.toast('Ein Import läuft noch – bitte warten oder abbrechen.', 5000); return; }
    const files = [];
    const marks = {};
    const trashDates = {};
    const skipped = [];
    let skippedN = 0; // übersprungene Dateien (eine Berichtszeile kann mehrere zählen)
    let backupAt = 0; // Datum der Sicherung (eisenlister-sicherung.json)
    const noteInfo = (info) => {
      Object.assign(marks, backupMarks(info));
      Object.assign(trashDates, backupTrashDates(info));
      try { backupAt = Math.max(backupAt, Date.parse(JSON.parse(info).erstellt) || 0); } catch { /* ohne Datum */ }
    };
    let zips = 0;
    ui.busy = { cancel: false };
    try {
      progress('Dateien werden gelesen …');
      for (const { file, handle } of items) {
        const kind = importKind(file.name);
        if (kind === 'zip') {
          zips++;
          let map;
          const broken = [];
          try {
            map = await readZip(new Uint8Array(await file.arrayBuffer()), { errors: broken });
          } catch (error) {
            skipped.push(`${file.name}: ${(error && error.message) || 'keine ZIP-Datei'}`);
            skippedN++;
            continue;
          }
          for (const b of broken) {
            // abgeschnittene ZIP: Hinweis (die vollständigen Einträge sind gerettet), keine übersprungene Datei
            if (b.unvollstaendig) { skipped.push(`${file.name}: ${b.error}`); continue; }
            skipped.push(`${b.name.split('/').pop()} (in ${file.name}): ${b.error}`);
            skippedN++;
          }
          let other = 0;
          let inner = 0;
          for (const [name, bytes] of map) {
            const base = name.split('/').pop();
            // Beigaben von macOS («__MACOSX/», «._Name») sind keine Projekte
            if (name.startsWith('__MACOSX/') || base.startsWith('._') || base === '.DS_Store') continue;
            if (base === BACKUP_INFO) noteInfo(zipText(bytes));
            else if (importKind(base) === 'datei') files.push({ name: base, text: zipText(bytes), zip: true, trash: inTrashDir(name) });
            else if (importKind(base) === 'zip') inner++;
            else other++;
          }
          if (other || inner) {
            skipped.push(`${file.name}: ${other + inner === 1 ? '1 andere Datei' : `${other + inner} andere Dateien`} übergangen${inner ? ` (davon ${inner} ZIP – bitte zuerst entpacken)` : ''}`);
            skippedN += other + inner;
          }
        } else if (kind === 'datei' && file.name === BACKUP_INFO) {
          // entpackte Sicherung: Archiv- und Anheft-Marken
          try { noteInfo(await file.text()); } catch { /* unlesbar: ohne Marken */ }
        } else if (kind === 'datei') {
          try {
            files.push({ name: file.name, text: await file.text(), handle: handle && handle.kind === 'file' ? handle : null, lastModified: file.lastModified || 0 });
          } catch (error) {
            skipped.push(`${file.name}: ${error.message || 'nicht lesbar'}`);
            skippedN++;
          }
        } else {
          skipped.push(`${file.name}: keine Eisenliste`);
          skippedN++;
        }
      }
      // eine einzelne Datei: öffnen wie bisher (mit allen Rückfragen)
      if (items.length === 1 && !zips && files.length === 1) {
        progress('');
        ui.busy = null;
        await d.openFile(items[0].file, files[0].handle);
        return;
      }
      if (!files.length) {
        progress('');
        await report([], skipped, { skippedN });
        return;
      }
      // Inhalt aller Projekte hier (ohne id): eine Datei ohne Datum, die schon als Kopie da ist, nicht nochmals kopieren
      let contents = null;
      const contentKnown = async (key) => {
        if (!contents) {
          contents = new Set();
          for (const { value } of await kvList('p:')) {
            try { if (value && value.model) contents.add(contentKey(sanitizeModel(value.model))); } catch { /* kaputt */ }
          }
        }
        return contents.has(key);
      };
      // folderLookup: ein Projekt, das hier nur im Team-Ordner liegt, kommt nur mit einem neueren Stand dazu
      const steps = await planImport(files, (id) => kvGet(pKey(id)), { contentKnown, trashLookup: (id) => kvGet(tKey(id)), folderLookup: d.folderLookup || null });
      files.forEach((f, i) => { steps[i].lastModified = f.lastModified || 0; });
      const done = await applyImport(steps, trashDates);
      // aus einer Sicherung übernommen: diese Stände liegen in einer Sicherung (sonst meldete das Band sie sofort als
      // «in keiner Datei und keiner Sicherung»)
      if (backupAt && done.fromZip.size) {
        const cur = await kvGet('sicherung');
        const ids = { ...(cur && cur.ids && typeof cur.ids === 'object' ? cur.ids : {}) };
        for (const [id, t] of done.fromZip) ids[id] = Math.max(ids[id] || 0, t);
        ui.sicherung = { ...(cur && cur.am ? cur : {}), am: Math.max((cur && cur.am) || 0, backupAt), ids };
        await kvSet('sicherung', ui.sicherung);
        d.broadcast({ type: 'sicherung' });
      }
      // Marken aus der Sicherung für die neu dazugekommenen Projekte
      const newMarks = Object.fromEntries(Object.entries(marks).filter(([id]) => done.added.has(id)));
      if (Object.keys(newMarks).length) {
        ui.ansicht = (await mergeAnsicht(newMarks)) || (await getAnsicht());
        d.broadcast({ type: 'ansicht' });
      }
      progress('');
      ui.view = 'list';
      ui.query = '';
      $('startSearch').value = '';
      render();
      // ein Profil (z. B. aus der Sicherung) nicht still übernehmen: im Bericht anbieten
      const prof = steps.findIndex((st) => st.action === 'profil');
      const choice = await report(steps, skipped, { profile: prof >= 0, skippedN });
      if (choice === 'profile') await d.openFile(new File([files[prof].text], files[prof].name, { type: 'application/json' }), null);
    } finally {
      ui.busy = null;
      progress('');
    }
  }

  async function applyImport(steps, trashDates = {}) {
    const ids = [];
    const added = new Set();
    const fromZip = new Map(); // id → geaendert der Stände, die aus einer Sicherung übernommen wurden
    let trashed = 0;
    const n = steps.length;
    for (let i = 0; i < n; i++) {
      const s = steps[i];
      if (ui.busy.cancel) {
        for (const t of steps.slice(i)) if (['neu', 'ersetzen', 'kopie', 'papierkorb'].includes(t.action)) t.action = 'abgebrochen';
        break;
      }
      try {
        if (s.action === 'papierkorb') {
          const t = (s.meta && Date.parse(s.meta.gespeichert)) || Date.now();
          const rec = makeRecord({ model: s.model, geaendert: t, quelle: 'browser' });
          if (await addToTrash(rec, trashDates[s.model.projekt.id] || Date.now())) trashed++;
          else { s.action = 'gleich'; s.papierkorbDa = true; }
        } else if (['neu', 'ersetzen', 'kopie'].includes(s.action)) {
          const json = JSON.stringify(s.model);
          const t = (s.meta && Date.parse(s.meta.gespeichert)) || s.lastModified || Date.now();
          const asCopy = s.action === 'kopie';
          const model = asCopy ? copyModel(s.model, 'aus Import') : s.model;
          // als Datei gesichert gilt nur, was aus einer Datei kommt: ein Stand aus der Sicherung steht in keiner
          // verknüpften Datei (ersetzt er einen Satz, bleiben dessen Datei-Angaben – dann heisst er «Änderungen im Browser»)
          const inFile = !asCopy && !s.zip;
          const rec = makeRecord({ model, saved: inFile ? json : null, basis: inFile && s.handle ? json : null, geaendert: t, quelle: inFile ? 'datei' : 'browser' });
          const r = await d.putProject(model.projekt.id, rec, { replace: s.action === 'ersetzen', keepCopy: s.keepCopy, handle: inFile ? s.handle : null, fromBackup: s.zip });
          if (r === 'offen') s.action = 'offen';
          else if (r === 'fehler') { s.action = 'fehler'; s.error = 'im Browser nicht abgelegt (Speicher voll?)'; }
          else if (r === 'ok') {
            ids.push(model.projekt.id);
            if (s.action === 'neu') added.add(model.projekt.id);
            if (s.zip && !asCopy) fromZip.set(model.projekt.id, t);
          }
        }
      } catch (error) {
        s.action = 'fehler';
        s.error = (error && error.message) || 'nicht gespeichert';
      }
      if (i % BATCH === BATCH - 1 || i === n - 1) {
        progress(`Import: ${i + 1} von ${n} …`, i < n - 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    if (ids.length) await d.libraryChanged(ids);
    if (trashed) {
      ui.trash = await listTrash();
      d.broadcast({ type: 'papierkorb' });
    }
    return { ids, added, fromZip };
  }

  // Bericht nach dem Import; profile = Knopf «Profil übernehmen» (Ergebnis 'profile'), sonst 'ok'
  function report(steps, skipped, { profile = false, skippedN = skipped.length } = {}) {
    const summary = [steps.length ? importSummary(steps) : '', skippedN ? `${skippedN === 1 ? '1 Datei' : `${skippedN} Dateien`} übersprungen` : ''].filter(Boolean).join(' · ') || 'nichts importiert';
    const lines = [];
    for (const s of steps) {
      if (WHY[s.action]) lines.push(`${s.name}: ${WHY[s.action](s)}`);
      if (s.kopieDa) lines.push(`${s.name}: ohne Datum und schon als Kopie «… (aus Import)» da – übersprungen`);
      if (s.action === 'papierkorb') lines.push(`${s.name}: lag beim Sichern im Papierkorb – wieder dort`);
      if (s.papierkorbDa) lines.push(`${s.name}: lag beim Sichern im Papierkorb; das Projekt gibt es hier schon – nicht übernommen`);
      if (s.keepCopy && s.action === 'ersetzen') lines.push(`${s.name}: neuerer Stand übernommen; der bisherige aus dem Browser bleibt als Kopie «Browser-Stand»`);
      // Hinweise beim Lesen (unsinnige Werte ersetzt, neuere Version) – nur, wo der Stand übernommen wurde
      if (['neu', 'ersetzen', 'kopie', 'papierkorb'].includes(s.action)) for (const note of s.notes || []) lines.push(`${s.name}: ${note}`);
    }
    lines.push(...skipped);
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'profile-dialog choice-dialog st-report';
      dlg.setAttribute('aria-labelledby', 'stReportTitle');
      dlg.innerHTML = `<form method="dialog"><h2 id="stReportTitle">Import</h2><p><b>${esc(summary)}</b></p>${lines.length ? `<ul class="st-report-list">${lines.slice(0, 200).map((l) => `<li>${esc(l)}</li>`).join('')}${lines.length > 200 ? `<li>… und ${lines.length - 200} weitere</li>` : ''}</ul>` : ''}<div class="dialog-actions"><button value="ok" class="primary">OK</button>${profile ? '<button value="profile">Profil übernehmen</button>' : ''}</div></form>`;
      document.body.appendChild(dlg);
      let done = false;
      const finish = (value = 'ok') => {
        if (done) return;
        done = true;
        try { if (dlg.open) dlg.close(); } catch { /* zu */ }
        dlg.remove();
        resolve(value);
      };
      dlg.querySelectorAll('button[value]').forEach((b) => b.addEventListener('click', (event) => { event.preventDefault(); finish(b.value); }));
      dlg.addEventListener('close', () => finish());
      dlg.addEventListener('cancel', (event) => { event.preventDefault(); finish(); });
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
      dlg.querySelector('button').focus();
    });
  }

  // ---------- Hineinziehen ----------
  async function onDrop(event) {
    const dt = event.dataTransfer;
    if (!dt) return;
    event.preventDefault();
    $('startView').classList.remove('drop');
    const entries = [...(dt.items || [])].filter((it) => it.kind === 'file');
    // Verweise sofort anfordern (nach dem ersten await gibt der Browser die Liste nicht mehr her)
    const handles = entries.map((it) => (typeof it.getAsFileSystemHandle === 'function' ? it.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null)));
    // Ordner auch ohne getAsFileSystemHandle erkennen (Firefox, Safari): dann sagen, dass es dort nicht geht
    const dirEntry = entries.some((it) => { try { const e = typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null; return Boolean(e && e.isDirectory); } catch { return false; } });
    const files = entries.length ? entries.map((it) => it.getAsFile()) : [...(dt.files || [])];
    const hs = await Promise.all(handles);
    const dir = hs.find((h) => h && h.kind === 'directory');
    if (dir || (dirEntry && !d.canFolders())) {
      if (!dir || !d.canFolders()) { d.toast('Ordner verbinden geht nur in Chrome oder Edge am Computer. Einzelne Dateien lassen sich hierher ziehen.', 7000); return; }
      const choice = await d.askChoice({
        title: 'Als Team-Ordner verbinden?',
        text: `«${dir.name}» verbinden: Seine Eisenlisten stehen dann hier in der Übersicht, und wer speichert, nimmt die Änderungen der anderen mit.`,
        choices: [{ value: 'go', label: 'Verbinden', primary: true }, { value: 'cancel', label: 'Abbrechen' }],
      });
      if (choice === 'go') await d.connectFolder(dir);
      return;
    }
    const items = files.map((file, i) => ({ file, handle: hs[i] || null })).filter((x) => x.file);
    if (!items.length) return;
    // die Übersicht erst zeigen, wenn wirklich importiert wird (mehrere Dateien, ZIP); eine einzelne Liste öffnet mit
    // ihren Rückfragen über dem Projekt (Abbrechen lässt es offen)
    const single = items.length === 1 && importKind(items[0].file.name) !== 'zip';
    if (!single && !ui.open) await show();
    await importItems(items);
  }

  // ---------- Zeigen, Verlassen ----------
  async function show({ push = true, replace = false } = {}) {
    if (ui.open) {
      if (matchMedia('(pointer: fine)').matches) $('startSearch').focus();
      return;
    }
    ui.editorScroll = window.scrollY;
    ui.open = true;
    ui.view = 'list';
    ui.shown = SHOWN;
    ui.sel = -1;
    ui.selKey = null;
    // jedes Mal die ganze Übersicht (eine alte Suche verwirrte)
    ui.query = '';
    ui.chip = 'aktiv';
    $('startSearch').value = '';
    document.body.classList.add('start-mode');
    $('startView').hidden = false;
    $('projectsButton').setAttribute('aria-pressed', 'true');
    if (location.hash !== '#projekte') {
      if (replace || !push) history.replaceState(history.state, '', '#projekte');
      else history.pushState({ start: true }, '', '#projekte');
    }
    const [ansicht, trash, sicherung] = await Promise.all([getAnsicht(), listTrash(), kvGet('sicherung'), d.foldersReady && d.foldersReady()]);
    ui.ansicht = ansicht;
    ui.trash = trash;
    ui.sicherung = sicherung && sicherung.am ? sicherung : null;
    render();
    window.scrollTo(0, 0);
    if (matchMedia('(pointer: fine)').matches) $('startSearch').focus();
    if (!ui.purged) {
      ui.purged = true;
      purgeTrash().then(async (n) => { if (n) { ui.trash = await listTrash(); d.broadcast({ type: 'papierkorb' }); render(); } }).catch(() => {});
    }
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage.estimate().then(({ usage }) => {
        if (!usage) return;
        ui.usage = `${usage < 1e6 ? `${Math.max(1, Math.round(usage / 1e3))} kB` : `${(usage / 1e6).toFixed(1)} MB`} im Browser belegt`;
        if (ui.open && ui.view === 'list') renderFoot();
      }).catch(() => {});
    }
  }

  // push: Adresse ohne #projekte als neuer Eintrag im Verlauf (Zurück führt wieder zur Übersicht)
  function hide({ push = true } = {}) {
    if (!ui.open) return;
    closeMenu();
    ui.open = false;
    document.body.classList.remove('start-mode', 'start-drop');
    $('startView').hidden = true;
    $('projectsButton').setAttribute('aria-pressed', 'false');
    if (location.hash === '#projekte') {
      const url = location.pathname + location.search;
      if (push) history.pushState(null, '', url); else history.replaceState(null, '', url);
    }
  }

  // zurück ins offene Projekt
  function leave() {
    const y = ui.editorScroll || 0;
    const had = $('startView').contains(document.activeElement);
    hide();
    requestAnimationFrame(() => window.scrollTo(0, y));
    if (had || document.activeElement === document.body) $('projectsButton').focus({ preventScroll: true });
  }

  // ---------- Ereignisse ----------
  function init() {
    $('projectsButton').addEventListener('click', () => { if (ui.open) leave(); else show(); });
    $('startContinue').addEventListener('click', continueWork);
    $('startNew').addEventListener('click', () => d.newProject());
    $('startOpen').addEventListener('click', async () => {
      const items = await d.pickFiles();
      if (items && items.length) importItems(items);
    });
    $('startSearch').addEventListener('input', () => {
      ui.query = $('startSearch').value;
      ui.shown = SHOWN;
      ui.view = 'list';
      ui.sel = ui.query.trim() ? 0 : -1;
      ui.selKey = null;
      render();
    });
    const view = $('startView');
    view.addEventListener('click', (event) => {
      const t = event.target;
      // Klick neben das offene Menü schliesst nur das Menü (öffnet nicht die Zeile darunter)
      if (ui.menu && !t.closest('.st-menu') && !t.closest('[data-menu]')) { closeMenu(); return; }
      const act = t.closest('[data-act]');
      if (act) {
        const a = act.dataset.act;
        if (a === 'new') d.newProject();
        else if (a === 'open') $('startOpen').click();
        else if (a === 'example') d.loadExample();
        else if (a === 'backup') backup();
        else if (a === 'trash') { ui.view = 'trash'; render(); }
        else if (a === 'back') { ui.view = 'list'; render(); }
        else if (a === 'cancel' && ui.busy) ui.busy.cancel = true;
        else if (a === 'suggest-archive') archiveSuggested(false);
        else if (a === 'suggest-quiet') archiveSuggested(true);
        return;
      }
      const exp = t.closest('[data-expand]');
      if (exp) {
        const key = exp.dataset.expand;
        if (ui.expanded.has(key)) ui.expanded.delete(key); else ui.expanded.add(key);
        render();
        const b = $('startBody').querySelector(`[data-expand="${CSS.escape(key)}"]`);
        if (b) b.focus();
        return;
      }
      const ol = t.closest('[data-open-list]');
      if (ol) {
        const cut = ol.dataset.openList.lastIndexOf('|');
        const r = rowByKey(ol.dataset.openList.slice(0, cut));
        if (r) openRow(r, { listIndex: Number(ol.dataset.openList.slice(cut + 1)) });
        return;
      }
      const chip = t.closest('[data-chip]');
      if (chip) { ui.chip = chip.dataset.chip; ui.shown = SHOWN; ui.sel = -1; ui.selKey = null; render(); return; }
      const sort = t.closest('[data-sort]');
      if (sort) {
        const key = sort.dataset.sort;
        if (ui.sortKey === key) {
          const cur = ui.sortDir || defaultDir(key);
          ui.sortDir = cur === 'asc' ? 'desc' : 'asc';
        } else {
          ui.sortKey = key;
          ui.sortDir = null;
        }
        render();
        return;
      }
      if (t.closest('[data-more]')) { ui.shown += SHOWN; render(); return; }
      const restoreBtn = t.closest('[data-restore]');
      if (restoreBtn) { restore(restoreBtn.dataset.restore); return; }
      const purgeBtn = t.closest('[data-purge]');
      if (purgeBtn) { purgeOne(purgeBtn.dataset.purge); return; }
      const menuBtn = t.closest('[data-menu]');
      if (menuBtn) { openMenu(menuBtn); return; }
      const rowAct = t.closest('[data-row-act]');
      if (rowAct && ui.menu) { rowAction(rowAct.dataset.rowAct, rowByKey(ui.menu.key)); return; }
      const link = t.closest('a.st-title');
      if (link) {
        // Strg/⌘/Umschalt+Klick: der Browser öffnet einen neuen Tab (#p/… bzw. #f/…)
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
      }
      const tr = t.closest('tr[data-key]');
      if (tr && (link || !t.closest('button, a, input, select, .st-menu'))) {
        const r = rowByKey(tr.dataset.key);
        pick(ui.visible.indexOf(r));
        openRow(r);
      }
    });
    view.addEventListener('change', (event) => {
      const sel = event.target.closest('[data-sortsel]');
      if (!sel) return;
      ui.sortKey = sel.value;
      ui.sortDir = null;
      render();
    });
    // Hineinziehen: die ganze Seite ist Ablagefläche (auch über dem Projekt – dann geht die Übersicht auf und zeigt
    // den Import). Ohne das öffnete der Browser die Datei selbst, und die App wäre weg. Ausnahme: Dateifelder (Logo,
    // Excel-Vorlage im Profil); in einem anderen offenen Dialog wird nichts übernommen
    const withFiles = (event) => event.dataTransfer && [...(event.dataTransfer.types || [])].includes('Files')
      && !(event.target && event.target.closest && event.target.closest('input[type="file"]'));
    document.addEventListener('dragover', (event) => {
      if (!withFiles(event)) return;
      event.preventDefault();
      const ok = !document.querySelector('dialog[open]');
      event.dataTransfer.dropEffect = ok ? 'copy' : 'none';
      if (ok && ui.open) view.classList.add('drop');
    });
    document.addEventListener('dragleave', (event) => { if (!event.relatedTarget) view.classList.remove('drop'); });
    document.addEventListener('drop', (event) => {
      if (!withFiles(event)) return;
      event.preventDefault();
      view.classList.remove('drop');
      if (!document.querySelector('dialog[open]')) onDrop(event);
    });
    // Klick ausserhalb der Übersicht (Kopfleiste) schliesst ein offenes Menü
    document.addEventListener('click', (event) => { if (ui.menu && !view.contains(event.target)) closeMenu(); });
    view.addEventListener('focusout', (event) => {
      // mit Tab aus dem Menü hinaus: Menü zu
      if (ui.menu && event.relatedTarget && ui.menu.el.contains(event.target) && !ui.menu.el.contains(event.relatedTarget)) closeMenu();
    });
    window.addEventListener('popstate', () => {
      if (location.hash === '#projekte') show({ push: false });
      else if (ui.open) hide({ push: false });
    });
    document.addEventListener('keydown', onKey);
  }

  function onKey(event) {
    if (!ui.open || document.querySelector('dialog[open]')) return;
    const a = document.activeElement;
    const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
    const inSearch = a === $('startSearch');
    const mod = event.ctrlKey || event.metaKey;
    if ((event.key === '/' && !typing) || (mod && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      $('startSearch').focus();
      $('startSearch').select();
      return;
    }
    if (event.key === 'Escape') {
      // Kopfmenü «⋯» (schmal) offen: Esc schliesst nur das Menü
      if (event.defaultPrevented || (d.moreMenuOpen && d.moreMenuOpen())) return;
      if (ui.menu) { const key = ui.menu.key; closeMenu(); const b = $('startBody').querySelector(`[data-menu="${CSS.escape(key)}"]`); if (b) b.focus(); return; }
      if (ui.busy) { ui.busy.cancel = true; return; }
      if (inSearch && $('startSearch').value) { $('startSearch').value = ''; ui.query = ''; ui.sel = -1; ui.selKey = null; render(); return; }
      if (ui.view === 'trash') { ui.view = 'list'; render(); return; }
      continueWork();
      return;
    }
    // Menü: Pfeiltasten, Pos1/Ende
    if (ui.menu && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const items = [...ui.menu.el.querySelectorAll('button')];
      if (!items.length) return;
      event.preventDefault();
      const i = items.indexOf(a);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (i + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[i < 0 && event.key === 'ArrowUp' ? items.length - 1 : next].focus();
      return;
    }
    if (ui.menu || ui.view !== 'list') return;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && (inSearch || !typing) && ui.visible.length) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      pick(Math.max(0, Math.min(ui.visible.length - 1, ui.sel < 0 ? 0 : ui.sel + step)));
      // ausserhalb des Suchfelds folgt der Fokus der Wahl: Enter und Entf treffen dieselbe Zeile wie die Marke
      if (!inSearch) {
        const r = ui.visible[ui.sel];
        const link = r && $('startBody').querySelector(`tr[data-key="${CSS.escape(r.key)}"] a.st-title`);
        if (link) link.focus({ preventScroll: true });
      }
      markSel();
      return;
    }
    // Enter öffnet: im Suchfeld den markierten bzw. ersten Treffer, sonst nur eine mit Pfeiltasten oder Klick
    // gewählte Zeile (nicht, wenn der Fokus nach einem Neuaufbau irgendwo liegt)
    if (event.key === 'Enter' && (inSearch || !typing) && !mod) {
      if (!inSearch && a && a.closest && a.closest('button, a, select, summary')) return;
      // leeres Suchfeld ohne Marke: nichts (nicht still das oberste Projekt)
      const r = inSearch ? ui.visible[ui.sel] || (ui.query.trim() ? ui.visible[0] : null) : ui.selKey ? ui.visible[ui.sel] : null;
      if (!r) return;
      event.preventDefault();
      openRow(r);
      return;
    }
    // Entf nur für eine gewählte Zeile (nicht für die Marke, die die Suche von selbst setzt)
    if (event.key === 'Delete' && !typing && ui.selKey && ui.visible[ui.sel]) {
      event.preventDefault();
      trashRow(ui.visible[ui.sel]);
    }
  }

  return {
    init,
    show,
    hide,
    leave,
    isOpen: () => ui.open,
    // Bibliothek oder Ordner geändert: neu zeichnen (nur wenn offen)
    refresh: () => { if (ui.open) render(); },
    reloadAnsicht: async () => { ui.ansicht = await getAnsicht(); if (ui.open) render(); },
    // Papierkorb nur nachladen, wenn die Übersicht offen ist (show() liest ihn ohnehin); viele Rundrufe kurz
    // hintereinander (Import) ergeben einmal Lesen
    reloadTrash: () => {
      if (!ui.open) return;
      clearTimeout(ui.trashTimer);
      ui.trashTimer = setTimeout(async () => { ui.trash = await listTrash(); if (ui.open) render(); }, 200);
    },
    reloadSicherung: async () => { const s = await kvGet('sicherung'); ui.sicherung = s && s.am ? s : null; if (ui.open) render(); },
    importItems,
    // Drucken (Strg+P) bei offener Übersicht: die Projekttabelle ohne Knöpfe (nicht die Liste des verdeckten Projekts)
    // Papierkorb: dessen Tabelle; Suche, Filter und «n von m» stehen im Titel
    printHtml: () => {
      const trash = ui.view === 'trash';
      const table = $('startBody').querySelector('table.start-table');
      const q = ui.query.trim();
      const info = trash ? [`${ui.trash.length === 1 ? '1 Projekt' : `${ui.trash.length} Projekte`}`]
        : [q ? `Suche «${q}»` : '', ui.chip !== 'aktiv' ? `Filter «${CHIP_NAMES[ui.chip]}»` : '', `${ui.visible.length} von ${ui.rows.length} Projekten`];
      const head = `<h2>${trash ? 'Papierkorb' : 'Projekte'} – Stand ${esc(new Date().toLocaleDateString('de-CH'))}</h2><p class="pp-start-info">${esc(info.filter(Boolean).join(' · '))}</p>`;
      if (!table) return `<div class="pp-start-wrap">${head}<p>${trash ? 'Der Papierkorb ist leer.' : 'Keine Projekte in dieser Auswahl.'}</p></div>`;
      const t = table.cloneNode(true);
      t.querySelectorAll('.st-act, .st-expand, .st-menu, .st-c-act, .visually-hidden').forEach((el) => el.remove());
      // Knöpfe und Links durch ihren Inhalt ersetzen (die Spalten der aufgeklappten Listen bleiben eigene Elemente)
      t.querySelectorAll('button, a').forEach((b) => b.replaceWith(...b.childNodes));
      t.className = 'pp-start';
      return `<div class="pp-start-wrap">${head}${t.outerHTML}</div>`;
    },
  };
}
