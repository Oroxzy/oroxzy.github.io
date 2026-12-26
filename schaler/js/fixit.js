// Ein Klick zur passenden Auswahl (Wunsch des Nutzers 23.12.2026: „bis man was findet … ein Knopf für eine
// Ein-Klick-Lösung; meistens hat man die gewählte Rahmenschalung, alles andere könnte man dazu mieten oder besorgen“).
// Reine Logik ohne Seite (Tests in Node); app.js baut daraus die Knöpfe „Lösung: … wählen“ an der Meldung und
// „Alles passend machen“.
//
// Fest bleiben die Rahmenschalung bzw. Schalhaut und Träger, die Geometrie und der Beton (H, L, v, T, Verfahren …).
// Getauscht werden nur Teile, die man dazu mietet oder besorgt – je Teil ein „Platz“ (SLOTS):
//   Schalungsdruck: Stützbock (und Abstand „berechnen“), Anker in der Bodenplatte (Art, Stab, Anzahl je Bock),
//                   Ankerstab (rückverankert mit passendem Dübel), Gurt bzw. Riegel (Profil, Anzahl nebeneinander)
//   Graben:         Wandprofil (Diele, Bohle, Träger), Longarine (Profil, Anzahl), Spriess bzw. Steife, Plattenlänge
//                   der Verbaubox (oder ein anderes System)
//   Auftrieb:       nichts – die Halter zählt die App schon passend ab
// Wahl je Platz: die Kandidaten stehen in der Reihenfolge Hersteller der Rahmenschalung (bzw. des bisherigen Teils),
// dann andere, darin aufsteigend nach Grösse; gewählt wird das erste, das danach nachgewiesen passt. So kommt das
// kleinste passende Teil, nie das grösste. Nur „prüfen“ (z. B. Bock ohne Belastungstabelle) oder eine neue Warnung
// zählt nicht als Lösung (Rückmeldung 23.12.: nur nachgewiesene Teile); ein Kandidat, der anderswo neue Fehler macht
// (Bock zu niedrig, Gurt über dem Bock …), scheidet ebenso aus. „Alles passend machen“ geht die Plätze reihum durch,
// bis nichts mehr über 100 % liegt (Abhängigkeiten: anderer Bock → andere Ankerkraft), höchstens ROUNDS Runden.
// Die Steiggeschwindigkeit ändert nur der eigene Knopf „Langsamer betonieren: v = … m/h“ (slowerFix), nie
// „Alles passend machen“.
// Rechnung, Normwerte und Meldungstexte bleiben unberührt: bewertet wird mit computeAll, messages und fieldMarks.
import { fixed } from '../shared/format.js';
import { L } from './i18n.js';
import { computeAll, messages, fieldMarks, verdict, footText } from './results.js';
import { getPath, setPath, syncCatalog, BACK_BASES } from './model.js';
import { DOCS, TIES, tieAllowed, PANELS, BEAMS, BRACE_FRAMES, ANCHOR_BASES, anchorCapacity, WALER_FAMILIES, walerNames, walerSection, MAKER_WALERS, makerWalerNames, usesPanel, nm } from './catalog.js';
import { partSpecs } from './inputs.js';
import { normalizeTrench, familyNames, WALL_FAMILY_NAMES, POST_FAMILIES, WALER_FAMILIES as TRENCH_WALER_FAMILIES, ROLLED_STRUT_FAMILIES, strutKind, strutLength, strutResistance, wallValues } from './trench.js';
import { WALL_PROFILES } from './trench-profiles.js';
import { CHANNEL_STRUTS, channelFits, TIMBER_STRUTS, timberStrut, timberResistance } from './trench-struts.js';
import { BOXES, BOX_DOCS } from './trench-boxes.js';
import { profileRecord } from '../shared/steel-sections.js';
import { slowerText } from './solution.js';
import { rateMethod, maxPressure } from './pressure.js';

const ERR = 100; // Fehler am Teil (Rechnung steht)
const BAD = 10; // Nachweis über 100 %
const WARN = 1; // „prüfen“ oder Warnung am Teil
const ROUNDS = 6;
const MAX_TRIES = 80; // höchstens so viele Kandidaten rechnet die Suche je Platz durch
const V_HALVINGS = 14; // Halbierungen bei der Suche nach der grössten Steiggeschwindigkeit (danach auf 0.1 m/h gerundet)
const V_HALVINGS_MAX = 1100; // Deckel: log2(grösste Zahl / 0.05) ≈ 1028, mehr braucht keine endliche Spanne
const V_SEARCH_TOP = 1e6; // m/h: darüber sucht „Langsamer betonieren“ nicht (dort ist der Druck längst voll hydrostatisch)
const f = (v, d = 2) => fixed(v, d);
// Kopie des Modells: structuredClone behält NaN einer ungültigen Eingabe (JSON machte daraus null, app.js verlöre dann
// den Rohtext dieses Felds)
const cloneModel = (m) => structuredClone(m);

// Stand der Rechnung wie in der App: Fehler, Meldungen, Markierungen an den Feldern, Zustand der Schalungsteile
export function evaluate(model) {
  try {
    const all = computeAll(model);
    const issues = all.issues || [];
    const msgs = issues.length ? [] : messages(model, all);
    const { marks, rows } = fieldMarks(model, all, msgs);
    // Gesamturteil wie im Kopf der Ergebniskarte (alle Nachweise, auch die ohne Platz: Gleiten, Sohldruck, Grundbruch …)
    return { all, issues, msgs, marks, rows, verdict: issues.length ? null : verdict(model, all) };
  } catch (error) {
    return { all: {}, issues: [{ path: '', text: String(error && error.message) }], msgs: [], marks: [], rows: {}, crashed: true };
  }
}

// ---------- Hersteller ----------

const makerOfDoc = (doc) => {
  const by = (DOCS[doc] && DOCS[doc].by) || (BOX_DOCS[doc] && BOX_DOCS[doc].by) || '';
  return by.split(/[\s(/]/)[0];
};
// Bezug: Hersteller der Rahmenschalung (bzw. der Träger), dann der des bisherigen Teils
function makerRank(m, ownDoc) {
  const form = m.system.form === 'panel' && PANELS[m.system.panel.type] ? makerOfDoc(PANELS[m.system.panel.type].doc)
    : BEAMS[m.members.beam.type] ? makerOfDoc(BEAMS[m.members.beam.type].doc) : '';
  const own = ownDoc ? makerOfDoc(ownDoc) : '';
  return (doc) => {
    const mk = makerOfDoc(doc);
    return mk && mk === form ? 0 : mk && mk === own ? 1 : 2;
  };
}
// stabil sortieren nach Schlüsseln (Rang, Grösse …)
const sortBy = (list, key) => list.map((x, i) => [key(x), i, x]).sort((a, b) => {
  for (let k = 0; k < a[0].length; k++) if (a[0][k] !== b[0][k]) return a[0][k] - b[0][k];
  return a[1] - b[1];
}).map((x) => x[2]);

const partTitle = (m, key, fallback) => {
  const row = partSpecs(m).find((r) => r.key === key);
  return row ? row.title : fallback;
};

// ---------- Plätze: Schalungsdruck ----------

const isBraceKind = (m) => m.system.kind === 'single';
const hasTies = (m) => m.system.kind === 'double' || m.system.kind === 'back';
const ABOVE_FRAME = /über dem Bock|above the frame/;

const frameSlot = {
  id: 'frame',
  row: 'frame',
  active: (m) => m.mode === 'pressure' && isBraceKind(m) && !!BRACE_FRAMES[m.system.brace.frame],
  paths: ['system.brace.frame', 'system.brace.spacingMode', 'system.brace.spacing', 'system.brace.hd', 'system.brace.b'],
  // Gurt bzw. oberster Gurt über dem Bock: kommt vom Bock
  owns: (x) => (x.path === 'system.auto.top' || /^system\.gurts\.\d+$/.test(x.path)) && ABOVE_FRAME.test(x.text),
  keys: ['system.brace.frame'],
  title: (m) => partTitle(m, 'frame', L('Stützbock', 'Brace frame')),
  name: (m) => nm(BRACE_FRAMES[m.system.brace.frame].name),
  candidates(m) {
    const br = m.system.brace;
    const out = [];
    const given = br.spacingMode === 'given';
    // vorgegebener Abstand über der Tabelle: zuerst nur „berechnen“
    if (given) out.push({ set: { 'system.brace.spacingMode': 'calc' }, label: L('Abstand „berechnen“', 'spacing “calculate”') });
    const rank = makerRank(m, BRACE_FRAMES[br.frame].doc);
    const ids = Object.keys(BRACE_FRAMES).filter((id) => id !== br.frame && !(BRACE_FRAMES[id].panelOnly && m.system.form !== 'panel'));
    for (const id of sortBy(ids, (id) => [rank(BRACE_FRAMES[id].doc), BRACE_FRAMES[id].Hmax])) {
      out.push({ set: { 'system.brace.frame': id }, sync: 'system.brace.frame' });
      if (given) out.push({ set: { 'system.brace.frame': id, 'system.brace.spacingMode': 'calc' }, sync: 'system.brace.frame' });
    }
    return out;
  },
};

// Anker in der Bodenplatte: gleiche Art (einbetoniert bzw. nachträglich gesetzt), zuerst die Anzahl je Bock wie
// bisher mit stärkerem Anker, dann mehr Anker (bis 4) – aufsteigend nach Tragkraft je Bock
const CAST = (id) => ANCHOR_BASES[id] && ANCHOR_BASES[id].kind === 'cast';
const capOf = (id, n) => { const c = anchorCapacity(id); return c ? c.F * n : 0; };
const baseName = (id) => nm(ANCHOR_BASES[id].name);
const slabSlot = {
  id: 'slab',
  row: 'slab',
  active: (m) => m.mode === 'pressure' && isBraceKind(m) && !!ANCHOR_BASES[m.system.brace.anchor],
  paths: ['system.brace.anchor', 'system.brace.count', 'system.brace.anchorF', 'system.brace.anchorAngle'],
  keys: ['system.brace.anchor', 'system.brace.count'],
  title: (m) => partTitle(m, 'slab', L('Anker in der Bodenplatte', 'Anchors in the base slab')),
  name: (m) => `${m.system.brace.count} × ${baseName(m.system.brace.anchor)}`,
  candidates(m) {
    const br = m.system.brace;
    const n0 = Number.isInteger(br.count) && br.count >= 1 ? br.count : 2;
    const cast = CAST(br.anchor);
    const now = capOf(br.anchor, Number.isInteger(br.count) ? br.count : 0);
    const rank = makerRank(m, ANCHOR_BASES[br.anchor].doc);
    const list = [];
    for (const id of Object.keys(ANCHOR_BASES).filter((id) => CAST(id) === cast)) {
      for (let n = n0; n <= Math.max(4, n0); n++) {
        if ((id === br.anchor && n === br.count) || capOf(id, n) <= now + 1e-9) continue;
        list.push({ id, n });
      }
    }
    const out = sortBy(list, (c) => [c.n - n0, rank(ANCHOR_BASES[c.id].doc), capOf(c.id, c.n)]).map((c) => ({ set: { 'system.brace.anchor': c.id, 'system.brace.count': c.n } }));
    if (br.spacingMode === 'given') out.push({ set: { 'system.brace.spacingMode': 'calc' }, label: L('Bockabstand „berechnen“', 'frame spacing “calculate”') });
    return out;
  },
};

// Ankerstab: zweihäuptig ein stärkerer Stab (aufsteigend nach Tragkraft); rückverankert Stab und Dübel mit gleichem
// Gewinde, der Dübel von gleicher Art (Fels bleibt Fels, einbetoniert nur, wenn er es schon ist); zuletzt „berechnen“
const BASE_GROUP = { rock: ['rock'], bonded: ['bonded', 'dropin', 'rock'], dropin: ['bonded', 'dropin', 'rock'], cast: ['cast', 'bonded', 'dropin', 'rock'] };
const tieName = (id) => nm(TIES[id].name);
const tieSlot = {
  id: 'tie',
  row: 'tie',
  active: (m) => m.mode === 'pressure' && hasTies(m) && !!TIES[m.system.tie.type],
  paths: ['system.tie.type', 'system.tie.F', 'system.back.base', 'system.tie.spacingMode', 'system.tie.spacing'],
  keys: ['system.tie.type', 'system.back.base'],
  title: (m) => partTitle(m, 'tie', L('Anker', 'Ties')),
  name: (m) => (m.system.kind === 'back' ? `${tieName(m.system.tie.type)} + ${baseName(m.system.back.base)}` : tieName(m.system.tie.type)),
  candidates(m) {
    const tie = m.system.tie;
    const rank = makerRank(m, TIES[tie.type].doc);
    const out = [];
    if (m.system.kind === 'back') {
      const base = ANCHOR_BASES[m.system.back.base];
      const kinds = BASE_GROUP[base ? base.kind : 'bonded'] || BASE_GROUP.bonded;
      const now = anchorCapacity(m.system.back.base, TIES[tie.type]);
      const list = [];
      for (const b of BACK_BASES.filter((id) => kinds.includes(ANCHOR_BASES[id].kind))) {
        for (const t of Object.keys(TIES).filter((id) => tieAllowed(id, m) && TIES[id].d === ANCHOR_BASES[b].d)) {
          const cap = anchorCapacity(b, TIES[t]).F;
          if ((b === m.system.back.base && t === tie.type) || cap <= (now ? now.F : 0) + 1e-9) continue;
          list.push({ b, t, cap });
        }
      }
      for (const c of sortBy(list, (c) => [c.cap, rank(TIES[c.t].doc), kinds.indexOf(ANCHOR_BASES[c.b].kind)])) out.push({ set: { 'system.tie.type': c.t, 'system.back.base': c.b } });
    } else {
      const ids = Object.keys(TIES).filter((id) => id !== tie.type && tieAllowed(id, m) && TIES[id].F > TIES[tie.type].F + 1e-9);
      for (const id of sortBy(ids, (id) => [rank(TIES[id].doc), TIES[id].F, TIES[id].d])) out.push({ set: { 'system.tie.type': id }, sync: 'system.tie.type' });
    }
    if (tie.spacingMode === 'given') out.push({ set: { 'system.tie.spacingMode': 'calc' }, label: L('Ankerabstand „berechnen“', 'tie spacing “calculate”') });
    return out;
  },
};

// Gurt bzw. Riegel: gleiche Reihe und Anzahl aufsteigend ab dem bisherigen Profil, dann mehr Profile nebeneinander,
// dann andere Reihen; Riegel eines Herstellers zuerst aus dessen Liste. Art „durchgehend“/„je Element“ bleibt.
const walerW = (name, n) => { const s = walerSection(name); return s ? s.W * n : 0; };
const walerSlot = {
  id: 'waler',
  row: 'waler',
  rows: ['waler', 'flat'],
  active: (m) => m.mode === 'pressure' && (!usesPanel(m) || isBraceKind(m)) && (!!MAKER_WALERS[m.members.waler.profile] || !!walerSection(m.members.waler.profile)),
  paths: ['members.waler.profile', 'members.waler.count', 'members.waler.length', 'members.waler.layout', 'members.waler.ties', 'members.waler.edge'],
  keys: ['members.waler.profile', 'members.waler.count'],
  title: (m) => partTitle(m, 'waler', L('Gurte', 'Walers')),
  name: (m) => (MAKER_WALERS[m.members.waler.profile] || m.members.waler.count === 1 ? m.members.waler.profile : `${m.members.waler.count} × ${m.members.waler.profile}`),
  // Als Generator: Die Liste entsteht erst beim Durchgehen (bestForSteps hört nach dem ersten passenden Teil bzw. nach
  // cap Rechnungen auf) – die Querschnittswerte der hinteren Reihen müssen so gar nicht erst gerechnet werden.
  *candidates(m) {
    const w = m.members.waler;
    const mk = MAKER_WALERS[w.profile];
    if (mk) {
      const list = makerWalerNames(mk.maker);
      for (const name of list.slice(list.indexOf(w.profile) + 1)) yield { set: { 'members.waler.profile': name } };
      if (mk.maker === 'Doka') return; // Doka-Tabelle gilt je Element an der Wand mit Ankern
    }
    const fam0 = mk ? 'UPN' : w.family;
    const n0 = mk ? (mk.count || 2) : (Number.isInteger(w.count) ? w.count : 1);
    const now = mk ? (mk.W || 0) : walerW(w.profile, n0);
    const families = [fam0, ...WALER_FAMILIES.filter((x) => x !== fam0)];
    const counts = [n0, ...[1, 2, 3, 4].filter((n) => n !== n0)];
    // je Reihe und Anzahl nur Profile, die mehr tragen als das bisherige (sonst passt es ja auch nicht)
    for (const [fam, n] of [[fam0, n0], ...counts.slice(1).map((n) => [fam0, n]), ...families.slice(1).flatMap((fam) => counts.map((n) => [fam, n]))]) {
      for (const name of walerNames(fam)) if (walerW(name, n) > now + 1e-9) yield { set: { 'members.waler.family': fam, 'members.waler.profile': name, 'members.waler.count': n } };
    }
  },
};

// ---------- Plätze: Graben ----------

// Gewicht g und W_y je Profilname gemerkt (die Kandidatenlisten fragen jedes Profil mehrfach)
const recordCache = new Map();
const recordOf = (name) => {
  if (recordCache.has(name)) return recordCache.get(name);
  const r = profileRecord(name);
  if (r) recordCache.set(name, r);
  return r;
};
const gOf = (name) => { const r = recordOf(name); return r ? r.g : Infinity; };
const wyOf = (name) => { const r = recordOf(name); return r ? r.Wy : 0; };

const sheetSlot = {
  id: 'sheet',
  active: (m) => m.mode === 'trench' && m.trench.wall === 'sheet',
  paths: ['trench.sheet.profile', 'trench.sheet.family'],
  keys: ['trench.sheet.profile'],
  title: () => L('Wand', 'Wall'),
  name: (m) => (WALL_FAMILY_NAMES[m.trench.sheet.family] ? `${m.trench.sheet.profile} (${L(...WALL_FAMILY_NAMES[m.trench.sheet.family]).replace(/ \S+$/, '')})` : m.trench.sheet.profile),
  candidates(m, ev) {
    const t = m.trench;
    const need = ev.all.trench && ev.all.trench.wall ? ev.all.trench.wall.Wreq : 0;
    const cur = WALL_PROFILES.find((p) => p.n === t.sheet.profile);
    const cat = cur ? cur.c : null;
    // gleiche Reihe, dann gleiche Art (Kanaldiele, Leichtprofil, Spundbohle), dann andere; je aufsteigend nach Gewicht
    const list = WALL_PROFILES.filter((p) => p.n !== t.sheet.profile && wallValues(p.n).W >= need - 1e-6);
    return sortBy(list, (p) => [p.f === t.sheet.family ? 0 : p.c === cat ? 1 : 2, wallValues(p.n).g]).map((p) => ({ set: { 'trench.sheet.family': p.f, 'trench.sheet.profile': p.n } }));
  },
};

const postSlot = {
  id: 'post',
  active: (m) => m.mode === 'trench' && m.trench.wall === 'soldier',
  paths: ['trench.post.profile', 'trench.post.family'],
  keys: ['trench.post.profile'],
  title: () => L('Rühlwandträger', 'Soldier piles'),
  name: (m) => m.trench.post.profile,
  candidates(m, ev) {
    const t = m.trench;
    const need = ev.all.trench && ev.all.trench.wall ? ev.all.trench.wall.Wreq : 0;
    const list = [];
    for (const fam of POST_FAMILIES) for (const n of familyNames('rolled', fam)) if (n !== t.post.profile && wyOf(n) >= need - 1e-6) list.push({ fam, n });
    return sortBy(list, (c) => [c.fam === t.post.family ? 0 : 1, gOf(c.n)]).map((c) => ({ set: { 'trench.post.family': c.fam, 'trench.post.profile': c.n } }));
  },
};

const trenchWalerSlot = {
  id: 'twaler',
  active: (m) => m.mode === 'trench' && m.trench.wall !== 'box',
  paths: ['trench.waler.profile', 'trench.waler.family', 'trench.waler.count'],
  keys: ['trench.waler.profile', 'trench.waler.count'],
  title: () => L('Longarine', 'Waler'),
  name: (m) => `${m.trench.waler.count > 1 ? `${m.trench.waler.count} × ` : ''}${m.trench.waler.profile}`,
  candidates(m, ev) {
    const w = m.trench.waler;
    const r = ev.all.trench;
    const need = r && r.waler ? r.waler.gov.waler.Wreq : 0;
    const list = [];
    for (const fam of TRENCH_WALER_FAMILIES) for (const n of [1, 2, 3, 4]) for (const p of familyNames('rolled', fam)) {
      if (fam === w.family && n === w.count && p === w.profile) continue;
      if (n * wyOf(p) >= need - 1e-6) list.push({ fam, n, p });
    }
    return sortBy(list, (c) => [c.fam === w.family ? 0 : 1, c.n === w.count ? 0 : 1, c.n * gOf(c.p)])
      .map((c) => ({ set: { 'trench.waler.family': c.fam, 'trench.waler.profile': c.p, 'trench.waler.count': c.n } }));
  },
};

// Spriess bzw. Steife: gleiche Reihe (Walzprofil, Holz gleicher Form, Kanalstrebe passender Länge), dann verwandte;
// Deckenstütze (nicht zugelassen) → Kanalstrebe, dann Rohr. Baugrube: nur Rohr und Walzprofil.
const strutSlot = {
  id: 'strut',
  active: (m) => m.mode === 'trench' && m.trench.wall !== 'box',
  paths: ['trench.strut.profile', 'trench.strut.family'],
  keys: ['trench.strut.family', 'trench.strut.profile'],
  title: (m) => (m.trench.layout === 'pit' ? L('Steife', 'Raker') : L('Spriess', 'Strut')),
  // Holz auf Englisch wie in Auswahl, Karte und Lösungsweg (timberName in trench-solution.js)
  name: (m) => L(m.trench.strut.profile, m.trench.strut.profile.replace('Rundholz', 'Round timber').replace('Kantholz', 'Squared timber')),
  candidates(m, ev) {
    const t = m.trench;
    const r = ev.all.trench;
    const s = r && r.strut;
    const pit = t.layout === 'pit';
    const kind = strutKind(t.strut.family);
    const out = [];
    const seen = new Set([`${t.strut.family}|${t.strut.profile}`]);
    const add = (fam, name) => { const k = `${fam}|${name}`; if (!seen.has(k)) { seen.add(k); out.push({ set: { 'trench.strut.family': fam, 'trench.strut.profile': name } }); } };
    // Druckkraft (Bemessung) und Knicklänge je Fall aus der Rechnung; ohne Rechnung (Fehler) alle der Reihe
    const cases = !s ? null : pit ? r.levels.map((lv) => ({ Lk: lv.rake.Lk, Nd: lv.strut.Nd })) : [{ Lk: s.Lk, Nd: s.Nd }];
    const rolledOk = (name) => !cases || cases.every((c) => { const x = strutResistance(name, { grade: t.grade, Lk: c.Lk, gammaM: t.gammaM, buckling: t.strut.buckling }); return x && Number.isFinite(x.NRd) && x.NRd >= c.Nd - 1e-6; });
    const rolled = (families) => {
      for (const fam of families) for (const n of sortBy(familyNames('rolled', fam), (n) => [gOf(n)])) if (rolledOk(n)) add(fam, n);
    };
    const N = s ? s.gov.strut.N : 0;
    const L0 = strutLength(t);
    const channels = () => { for (const c of sortBy(CHANNEL_STRUTS.filter((c) => channelFits(c, L0) && c.Fzul >= N - 1e-6), (c) => [c.g])) add('KS', c.name); };
    if (kind === 'rolled' || pit) {
      const own = ROLLED_STRUT_FAMILIES.includes(t.strut.family) ? t.strut.family : 'ROR';
      rolled([own, ...ROLLED_STRUT_FAMILIES.filter((x) => x !== own)]);
    } else if (kind === 'timber') {
      const shape = timberStrut(t.strut.profile) ? timberStrut(t.strut.profile).shape : null;
      const Lk = s ? s.Lk : 0;
      const ok = (n) => !s || timberResistance(n, Lk).NRd >= s.Nd - 1e-6;
      const list = TIMBER_STRUTS.filter((x) => ok(x.name));
      for (const x of sortBy(list, (x) => [x.shape === shape ? 0 : 1, timberResistance(x.name, Lk || 1).g])) add('HOLZ', x.name);
      rolled(['ROR']);
    } else {
      channels();
      rolled(['ROR']);
    }
    return out;
  },
};

// Verbaubox: im gleichen System kürzere Platten (tragen mehr), die längste, die passt; dann andere Systeme, zuerst
// desselben Herstellers. Grund- und Aufsatzplatte rücken auf den nächsten Wert des Systems (normalizeTrench).
const boxMaker = (id) => makerOfDoc(BOXES[id].doc);
const boxSlot = {
  id: 'box',
  active: (m) => m.mode === 'trench' && m.trench.wall === 'box',
  paths: ['trench.box.L', 'trench.box.type', 'trench.box.H', 'trench.box.top'],
  keys: ['trench.box.type', 'trench.box.L', 'trench.box.H', 'trench.box.top'],
  title: () => L('Verbaubox', 'Trench box'),
  name: (m) => `${nm(BOXES[m.trench.box.type].name)}, L = ${f(m.trench.box.L)} m`,
  candidates(m) {
    const b = m.trench.box;
    const out = [];
    const own = BOXES[b.type];
    for (const len of own.lengths.filter((x) => x.L < b.L - 1e-9).sort((x, y) => y.L - x.L)) out.push({ set: { 'trench.box.L': len.L } });
    const others = Object.keys(BOXES).filter((id) => id !== b.type);
    for (const id of sortBy(others, (id) => [boxMaker(id) === boxMaker(b.type) ? 0 : 1])) {
      for (const len of [...BOXES[id].lengths].sort((x, y) => y.L - x.L)) out.push({ set: { 'trench.box.type': id, 'trench.box.L': len.L } });
    }
    return out;
  },
};

const SLOTS = [frameSlot, slabSlot, tieSlot, walerSlot, sheetSlot, postSlot, trenchWalerSlot, strutSlot, boxSlot];
// Teile, die fest bleiben (Rahmenschalung, Schalhaut, Träger): nur Hinweis
const HELD_ROWS = ['panel', 'sheet', 'beam'];

const slotsFor = (m) => SLOTS.filter((s) => s.active(m));
const ownsIssue = (slot, x) => slot.paths.includes(x.path) || (!!slot.owns && slot.owns(x));
const slotRows = (slot) => slot.rows || (slot.row ? [slot.row] : []);

function slotScore(slot, ev) {
  let s = 0;
  for (const x of ev.issues) if (ownsIssue(slot, x)) s += ERR;
  if (ev.issues.length) return s; // ohne Rechnung zählen nur die Fehler
  for (const r of slotRows(slot)) s += ev.rows[r] === 'bad' ? BAD : ev.rows[r] === 'warn' ? WARN : 0;
  // soft: bedingter Hinweis (U-Bohlen: W gilt bei schubfesten Schlössern) – kein „prüfen“
  for (const k of ev.marks) if (slot.paths.includes(k.path)) s += k.kind === 'bad' || k.kind === 'error' ? BAD : k.soft ? 0 : WARN;
  return s;
}

function applyPatch(m, patch) {
  const c = cloneModel(m);
  for (const [path, value] of Object.entries(patch.set)) setPath(c, path, value);
  if (c.mode === 'trench') normalizeTrench(c.trench);
  syncCatalog(c, patch.sync || '');
  return c;
}

// Kennung einer Warnung: Feld und Text ohne Zahlen (dieselbe Warnung mit anderen Werten ist nicht neu)
const warnKey = (x) => `${x.path || ''}|${x.text.replace(/[−-]?\d+(?:[.,]\d+)*/g, '#')}`;
// Warnungen ausserhalb des Platzes (auch ohne Feld, z. B. „Sehr enge Bockstellung“), andere Zeilen mit „prüfen“,
// dazu die festen Teile über 100 % (flagged: Zeilen, die schon „prüfen“ oder über 100 % zeigen, zählen danach nicht
// als neu)
const foreign = (slot, ev) => {
  const own = slotRows(slot);
  const rows = Object.keys(ev.rows).filter((r) => !own.includes(r));
  return {
    warns: new Set([...ev.msgs.filter((x) => x.kind === 'warn' && !x.soft && !slot.paths.includes(x.path)).map(warnKey), ...rows.filter((r) => ev.rows[r] === 'warn').map((r) => `row:${r}`)]),
    flagged: new Set(rows.map((r) => `row:${r}`)),
    held: new Set(HELD_ROWS.filter((r) => ev.rows[r] === 'bad')),
  };
};

// Die Suche rechnet je Kandidat einmal. Als Generator gibt sie nach jeder Rechnung ab (yield): app.js lässt sie so in
// Stücken laufen, der Browser bleibt dazwischen bedienbar. drain() rechnet sie in einem Zug (Node, Tests).
const drain = (gen) => {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};

// bester Kandidat eines Platzes: das erste, das danach nachgewiesen passt – Rechnung ohne Fehler, Stand 0 (nicht über
// 100 %, nicht „prüfen“), keine neue Warnung irgendwo, kein festes Teil neu über 100 %; sonst keiner
function* bestForSteps(slot, m, ev, { cap = MAX_TRIES } = {}) {
  const before = foreign(slot, ev);
  let tried = 0;
  for (const patch of slot.candidates(m, ev)) {
    if (tried >= cap) break;
    tried++;
    const c = applyPatch(m, patch);
    const e = evaluate(c);
    yield;
    if (e.crashed || e.issues.length) continue;
    const after = foreign(slot, e);
    if ([...after.held].some((r) => !before.held.has(r))) continue;
    if ([...after.warns].some((p) => !before.warns.has(p) && !before.flagged.has(p))) continue;
    if (slotScore(slot, e) === 0) return { m: c, ev: e, patch };
  }
  return null;
}

// ---------- Öffentlich ----------

// Plätze, deren Teil nicht passt (Fehler oder Nachweis über 100 %), und feste Teile über 100 %
export function fitState(model, ev = evaluate(model)) {
  const foreignErrors = ev.issues.filter((x) => !slotsFor(model).some((s) => ownsIssue(s, x)));
  const slots = foreignErrors.length ? [] : slotsFor(model).map((s) => ({ s, score: slotScore(s, ev) })).filter((x) => x.score >= BAD)
    .map(({ s, score }) => ({ id: s.id, row: s.row || null, paths: s.paths, title: s.title(model), score }));
  const held = foreignErrors.length || ev.issues.length ? [] : HELD_ROWS.filter((r) => ev.rows[r] === 'bad').map((r) => ({ row: r, title: partTitle(model, r, r) }));
  return { slots, held, blocked: foreignErrors.length > 0, needed: !foreignErrors.length && (slots.length > 0 || held.length > 0) };
}

// Lösung für einen Platz: { id, title, name, model, changes } oder null (kein Teil passt nachgewiesen).
// „Alles passend machen“ ändert genau dann etwas, wenn ein Platz eine Lösung hat (fitAll nimmt in der ersten Runde die
// erste davon): app.js zeigt den Knopf darum erst, wenn die Suche eine gefunden hat.
export function* fixSlotSteps(model, id, ev = evaluate(model)) {
  const slot = slotsFor(model).find((s) => s.id === id);
  if (!slot || slotScore(slot, ev) < BAD) return null;
  const best = yield* bestForSteps(slot, model, ev);
  if (!best) return null;
  return { id, title: slot.title(model), name: best.patch.label || slot.name(best.m), model: best.m, changes: changesOf(model, best.m) };
}
export const fixSlot = (model, id, ev) => drain(fixSlotSteps(model, id, ev));

// Was hat sich geändert? Je Platz das Teil, dazu „berechnen“ beim Bock- bzw. Ankerabstand
const SPACINGS = [
  { path: 'system.brace.spacingMode', title: () => L('Bockabstand', 'Frame spacing') },
  { path: 'system.tie.spacingMode', title: () => L('Ankerabstand', 'Tie spacing') },
];
function changesOf(before, after) {
  const out = [];
  for (const slot of SLOTS) {
    if (!slot.active(before) || !slot.active(after)) continue;
    if (slot.keys.every((k) => Object.is(getPath(before, k), getPath(after, k)))) continue;
    out.push({ id: slot.id, title: slot.title(after), from: slot.name(before), to: slot.name(after), paths: slot.keys });
  }
  if (after.mode === 'pressure') {
    for (const sp of SPACINGS) {
      if (getPath(before, sp.path) !== getPath(after, sp.path)) out.push({ id: sp.path, title: sp.title(), from: L('höchstens', 'at most'), to: L('berechnen', 'calculate'), paths: [sp.path] });
    }
  }
  return out;
}

// alles ≤ 100 % und ohne Fehler: keine rote Zeile, keine rote Markierung – und das Gesamturteil der Ergebniskarte ist
// nicht ✕ (Rechenrunde 24.12., K2: vorher meldete der Knopf Erfolg, obwohl Gleiten, Sohldruck, Ausmitte, Grundbruch
// oder ein Lager auf Zug ✕ blieb – diese Nachweise haben weder Zeile noch Feld)
const fitsAll = (e) => !e.issues.length && !Object.values(e.rows).includes('bad') && !e.marks.some((k) => k.kind === 'bad' || k.kind === 'error') && !(e.verdict && e.verdict.tone === 'bad');

// Nachweise ✕, die kein offener Platz und kein festes Teil schon nennt: { title, help }
function leftover(ev, st) {
  if (!ev.verdict) return [];
  const named = new Set([...st.slots.map((x) => x.id), ...st.held.map((h) => h.row)]);
  return ev.verdict.bad.filter((c) => !c.part || !named.has(c.part)).map((c) => ({ title: c.govern ? `${c.title} (${c.govern})` : c.title, help: c.help }));
}

// Alles passend machen: { model, changes, ok, remaining, hints, message }
export function* fitAllSteps(model) {
  let m = cloneModel(model);
  let ev = evaluate(m);
  yield;
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (const slot of slotsFor(m)) {
      if (slotScore(slot, ev) < BAD) continue;
      const best = yield* bestForSteps(slot, m, ev);
      if (!best) continue;
      m = best.m;
      ev = best.ev;
      moved = true;
    }
    if (!moved) break;
  }
  const st = fitState(m, ev);
  const changes = changesOf(model, m);
  const ok = !st.slots.length && !st.held.length && fitsAll(ev);
  const left = ok ? [] : leftover(ev, st);
  const hints = ok ? [] : yield* hintsForSteps(model, m, ev, st, left);
  return { model: m, changes, ok, remaining: [...st.slots.map((s) => s.title), ...st.held.map((h) => h.title), ...left.map((x) => x.title)], hints, message: messageOf(model, changes, ok, st, hints, left, footOpen(m, ev)) };
}
export const fitAll = (model) => drain(fitAllSteps(model));

// grösste Steiggeschwindigkeit (auf 0.1 m/h abgerundet), bei der ok(Stand) gilt; null ohne v im Verfahren oder wenn
// auch langsames Betonieren nicht hilft
function* vLimitSteps(model, ok) {
  const p = model.pressure;
  if (model.mode !== 'pressure' || !rateMethod(p.method)) return null;
  const at = function* (v) {
    const c = cloneModel(model);
    c.pressure.rate = { ...c.pressure.rate, mode: 'direct', v };
    const e = evaluate(c);
    yield;
    return ok(e);
  };
  const now = evaluate(model);
  yield;
  const vNow = now.all && now.all.fw && now.all.fw.pressure ? now.all.fw.pressure.v : p.rate.v;
  if (!(vNow > 0.1) || (yield* at(vNow))) return null;
  const step = (k) => Math.round(k) / 10;
  // „voll hydrostatisch“ (σ = γ·H: gekappt oder F1–F4 über 7 m/h) nur aus dem Druckansatz, in v monoton
  const full = (v) => { const q = maxPressure({ method: p.method, H: p.H, gamma: p.gamma, v, din: p.din, es: p.es, liquid: p.liquid }); return q.sigma >= q.hydro - 1e-9; };
  // Änderungsprüfung 3, Fund 5: Bei v ≥ ~9e306 m/h lief (hi − lo)/0.05 über (halvings = Infinity, Suche ohne Ende;
  // im anderen Zweig kTop = Infinity). Ist der Druck schon bei V_SEARCH_TOP voll hydrostatisch, ist jede Rechnung
  // zwischen V_SEARCH_TOP und v dieselbe wie bei v (passt also nicht): Die Suche beginnt dann bei V_SEARCH_TOP.
  // Bis v = 1e6 m/h bleibt alles wie vorher; ohne endlichen Zehntel gibt es keinen Vorschlag.
  const vTop = vNow > V_SEARCH_TOP && full(V_SEARCH_TOP) ? V_SEARCH_TOP : vNow;
  const kTop = Math.ceil(vTop * 10 - 1e-9) - 1; // grösster Zehntel unter v
  if (!Number.isFinite(kTop)) return null;
  // Rechenrunde 24.12., L-10 b: „passt“ ist in v nicht immer monoton – mit „Abstand berechnen“ werden bei kleinem v
  // die Felder weiter und die Ebenheit kippt (Träger 129 % bei v = 4.88, alles erfüllt bei v = 1.0 … 1.8, bei 0.1
  // wieder ✕). Passt v = 0.1 nicht, darum die Zehntel von oben her durchgehen statt aufzugeben (vorher: kein Knopf).
  if (!(yield* at(0.1))) {
    // Deckel (Änderungsprüfung 24.12., Fund 5): Ist der Druck bei v schon voll hydrostatisch (σ = γ·H: gekappt oder
    // F1–F4 über 7 m/h), ändert sich die Rechnung erst unter dem kleinsten solchen Zehntel – alles darüber ist dieselbe
    // Rechnung wie bei v und passt also nicht. Dieses Zehntel per Halbierung nur aus dem Druckansatz (keine ganze
    // Rechnung); „voll hydrostatisch“ ist in v monoton. Vorher: v = 2000 m/h → 20 000 Rechnungen (1.3 s).
    let from = kTop;
    if (full(vNow) && kTop >= 2 && full(step(kTop))) {
      let a = 1; // step(a) gilt als nicht voll hydrostatisch (bzw. Untergrenze der Suche)
      let b = kTop; // step(b) voll hydrostatisch
      while (b - a > 1) {
        const mid = Math.floor((a + b) / 2);
        if (full(step(mid))) b = mid;
        else a = mid;
      }
      from = b - 1;
    }
    for (let k = from; k >= 2; k--) if (yield* at(step(k))) return step(k);
    return null;
  }
  let lo = 0.1;
  let hi = vTop;
  // Änderungsprüfung 2, Fund 4: 14 Halbierungen lösen nur bis v ≈ 820 m/h auf 0.05 m/h auf; darüber endete die Suche
  // zu tief (single-panel: 1.8 m/h bis v = 1000, aber 0.2 m/h bei v = 100 000). Darum so viele Halbierungen, dass die
  // Spanne unter 0.05 m/h fällt – bis v ≈ 820 m/h bleiben es 14 (gleiches Ergebnis wie vorher).
  const halvings = Math.min(V_HALVINGS_MAX, Math.max(V_HALVINGS, Math.ceil(Math.log2((hi - lo) / 0.05))));
  for (let i = 0; i < halvings; i++) {
    const mid = (lo + hi) / 2;
    if (yield* at(mid)) lo = mid;
    else hi = mid;
  }
  let k = Math.floor(lo * 10 + 1e-9);
  // L-10 a: Die Grenze liegt oft genau auf einem Zehntel (σ = 14·v + 18 = 60 bei v = 3.0); die Halbierung endet knapp
  // darunter und das Abrunden gab 2.9. Darum den nächsten Zehntel nachprüfen (vorher 2.9, jetzt 3.0 m/h).
  if (k + 1 <= kTop && (yield* at(step(k + 1)))) k += 1;
  return k >= 1 && (yield* at(step(k))) ? step(k) : null;
}
export const vLimit = (model, ok) => drain(vLimitSteps(model, ok));

const slowerHint = (model, v) => (v ? L(`langsamer betonieren: v ≤ ${f(v, 1)} m/h`, `pour more slowly: v ≤ ${f(v, 1)} m/h`) : slowerText(model.pressure.method).replace(/^./, (c) => c.toLowerCase()));

// Eingabe je Angabeart der Steiggeschwindigkeit (pressure.js riseRate): direkt v; aus der Betonierleistung v = Q/A,
// also Q = v·A (abgerundet auf 0.01 m³/h); Kübel Q = V_K·60/t_K, also t_K = V_K·60/(v·A) (aufgerundet auf 0.1 min,
// der Kübelinhalt bleibt). Gerundet wird immer zur langsameren Seite; geht es knapp nicht auf, ein Schritt weiter.
const RATE_INPUTS = {
  direct: { path: 'pressure.rate.v', title: () => L('Steiggeschwindigkeit', 'Rate of rise'), unit: 'm/h', d: 1, values: (r, v) => [v] },
  output: { path: 'pressure.rate.Q', title: () => L('Betonierleistung', 'Placing rate'), unit: 'm³/h', d: 2, values: (r, v, A) => { const q = Math.floor(v * A * 100 + 1e-9) / 100; return [q, q - 0.01, q - 0.02]; } },
  bucket: { path: 'pressure.rate.bucketMinutes', title: () => L('ein Kübel alle', 'one bucket every'), unit: 'min', d: 1, values: (r, v, A) => { const t = Math.ceil(((r.bucketVolume * 60) / (v * A)) * 10 - 1e-9) / 10; return [t, t + 0.1, t + 0.2]; } },
};

// Knopf „Langsamer betonieren: v = … m/h“: grösste Steiggeschwindigkeit (aus der Grenze, auf 0.1 m/h abgerundet), bei
// der das Teil (target: Platz wie 'frame' oder feste Zeile wie 'panel') bzw. ohne target alles passt – nachgeprüft mit
// der neuen Eingabe. Ändert nur die Eingabe der gewählten Angabeart. null bei Verfahren ohne v (hydrostatisch,
// Flüssigkeit), wenn es schon passt oder auch langsames Betonieren nicht hilft.
// Liefert { v, label, title, model, changes }
export function* slowerFixSteps(model, target = null) {
  if (model.mode !== 'pressure' || !rateMethod(model.pressure.method)) return null;
  let ok = fitsAll;
  let title = '';
  if (target) {
    const slot = slotsFor(model).find((s) => s.id === target);
    if (slot) {
      ok = (e) => !e.issues.length && slotScore(slot, e) < BAD;
      title = slot.title(model);
    } else if (HELD_ROWS.includes(target)) {
      ok = (e) => !e.issues.length && e.rows[target] !== 'bad';
      title = partTitle(model, target, target);
    } else return null;
  }
  const v = yield* vLimitSteps(model, ok);
  if (!v) return null;
  const rate = model.pressure.rate;
  const input = RATE_INPUTS[rate.mode || 'direct'];
  const ev = evaluate(model);
  yield;
  const A = ev.all && ev.all.fw && ev.all.fw.plan ? ev.all.fw.plan.A : NaN;
  if (!input || (input !== RATE_INPUTS.direct && !(A > 0))) return null;
  for (const value of input.values(rate, v, A)) {
    if (!(value > 0)) continue;
    const c = cloneModel(model);
    setPath(c, input.path, Math.round(value * 1e6) / 1e6);
    const e = evaluate(c);
    yield;
    if (!ok(e)) continue;
    const to = `${f(getPath(c, input.path), input.d)} ${input.unit}${input === RATE_INPUTS.direct ? '' : ` (v = ${f(v, 1)} m/h)`}`;
    return {
      v,
      label: L(`Langsamer betonieren: v = ${f(v, 1)} m/h`, `Pour slower: v = ${f(v, 1)} m/h`),
      title,
      model: c,
      changes: [{ id: 'rate', title: input.title(), from: `${getPath(model, input.path)} ${input.unit}`, to, paths: [input.path] }],
    };
  }
  return null;
}
export const slowerFix = (model, target = null) => drain(slowerFixSteps(model, target));

// Was hilft, wenn der Knopf allein nicht reicht (die Eingaben, die er festhält)
const REMEDY = {
  slab: () => L('Bockabstand von Hand kleiner wählen', 'choose a smaller frame spacing by hand'),
  tie: () => L('Ankerabstand verkleinern', 'reduce the tie spacing'),
  waler: () => L('Gurte enger setzen oder kürzere Felder', 'place the walers closer or use shorter spans'),
  sheet: () => L('eine weitere Lage einziehen oder die Lagen anders verteilen', 'add another level or redistribute the levels'),
  post: () => L('Trägerabstand verkleinern oder eine weitere Lage einziehen', 'reduce the pile spacing or add another level'),
  twaler: () => L('Spriessabstand verkleinern', 'reduce the strut spacing'),
  strut: () => L('Spriessabstand verkleinern', 'reduce the strut spacing'),
  box: () => L('Auflast neben dem Graben verkleinern oder anders verbauen', 'reduce the surcharge next to the trench or use other shoring'),
};

// Was hilft, wenn nicht alles passt: langsamer betonieren nur mit dem v, das auch der Knopf setzt (slowerFix ohne
// target: danach passt alles) – hilft es nicht, kein solcher Rat; ohne v im Verfahren niedrigere Abschnitte bzw.
// weniger hoch füllen; feste Rahmenschalung: die Variante mit stärkerem Ankersystem; Schalhaut und Träger: enger
function* hintsForSteps(model, m, ev, st, left = []) {
  const hints = [];
  if (model.mode === 'pressure' && (st.held.length || st.slots.length || left.length)) {
    const noV = !rateMethod(m.pressure.method);
    const v = noV ? null : yield* vLimitSteps(m, fitsAll);
    const ways = [];
    if (v || (noV && (st.held.length || st.slots.some((s) => s.id === 'frame')))) ways.push(slowerHint(model, v));
    const rows = st.held.map((h) => h.row);
    if (rows.includes('panel') && ev.all.fw) {
      const pd = PANELS[m.system.panel.type];
      // mit dem Lastbeiwert (γ_F > 1.5 verschärft p_zul im Verhältnis γ_F/1.5, Opus-Prüfung 26.12., F3)
      const sigma = (ev.all.fw.kZul || 1) * ev.all.fw.pressure.sigma;
      const alt = Object.entries(PANELS).filter(([id, x]) => id !== m.system.panel.type && x.doc === pd.doc && x.pzul >= sigma - 1e-9).sort((a, b) => a[1].pzul - b[1].pzul)[0];
      if (alt) ways.push(L(`${nm(alt[1].name)} wählen (zulässig ${alt[1].pzul} kN/m²)`, `choose ${nm(alt[1].name)} (permissible ${alt[1].pzul} kN/m²)`));
    } else if (rows.some((r) => r !== 'panel')) ways.push(L('Trägerabstand verkleinern', 'reduce the beam spacing'));
    if (ways.length) hints.push(ways.join(L(' oder ', ' or ')));
  }
  // Der Rat steht ohne den Titel des Teils davor: Die Teile nennt die Meldung schon unter „bleibt“, in derselben
  // Reihenfolge (Änderungsprüfung 24.12., Fund 4: „bleibt: Grundbruch. Was hilft: Grundbruch: …“)
  for (const s of st.slots) if (REMEDY[s.id]) hints.push(REMEDY[s.id]());
  // Nachweise ohne Platz (Gleiten, Grundbruch, System ohne Druckanker nicht tragfähig, Anker mit eigenen Werten …): der Rat aus der Nachweisliste
  for (const x of left) if (x.help) hints.push(x.help);
  return hints;
}

// Fusslager (Rechenrunde 24.12. (6)): Das Urteil ist „!“ – die Erfolgsmeldung nennt die offene Fusskraft, statt nur
// „Alles passt schon“ zu sagen
// Grabenverbau (Opus-Prüfung 26.12.2026, U8): ebenso der offene Punkt der Box bzw. der geneigten Spriesse („Nicht
// nachgewiesen: …“ aus dem Urteil), sonst meldete der Knopf Erfolg neben einem „!“ im Kopf
const footOpen = (m, ev) => {
  if (ev.all && ev.all.fw && ev.all.fw.foot && ev.all.fw.foot.low) return footText(ev.all.fw, m.pressure.method === 'liquid');
  if (ev.all && ev.all.trench && !(ev.all.issues && ev.all.issues.length)) {
    const v = verdict(m, ev.all);
    return v.tone === 'warn' ? v.caution.replace(/^(Nicht nachgewiesen|Not checked):\s*/, '') : '';
  }
  return '';
};
function messageOf(model, changes, ok, st, hints, left = [], open = '') {
  const parts = [];
  if (changes.length) {
    const list = changes.map((c) => `${c.title} → ${c.to}`);
    parts.push(L(`Geändert: ${list.join('; ')}.`, `Changed: ${list.join('; ')}.`));
  }
  if (ok) {
    if (!changes.length) parts.push(open ? L('Die Nachweise sind erfüllt.', 'The checks are satisfied.') : L('Alles passt schon.', 'Everything fits already.'));
    if (open) parts.push(L(`Offen bleibt: ${open}.`, `Still open: ${open}.`));
    return parts.join(' ');
  }
  const rest = st.slots.map((s) => s.title).concat(st.held.map((h) => h.title), left.map((x) => x.title)).join(', ');
  // Nachweise ohne Prozentzahl dabei (Lager auf Zug, System ohne Druckanker nicht tragfähig): „bleibt“ statt „über 100 % bleibt“
  const de = left.length ? 'bleibt' : 'über 100 % bleibt';
  const en = left.length ? 'remaining' : 'still above 100 %';
  // die Rahmenschalung (bzw. Schalhaut und Träger) wählt der Knopf nie um
  const own = model.mode === 'pressure' ? (usesPanel(model) ? nm(PANELS[model.system.panel.type].name) : L('dieser Schalhaut und diesen Trägern', 'this sheathing and these beams')) : '';
  if (st.held.length) parts.push(L(`Mit ${own} keine vollständige Lösung – ${de}: ${rest}.`, `No complete solution with ${own} – ${en}: ${rest}.`));
  else parts.push(rest ? L(`Keine vollständige Lösung – ${de}: ${rest}.`, `No complete solution – ${en}: ${rest}.`) : L('Keine vollständige Lösung.', 'No complete solution.'));
  if (hints.length) parts.push(L(`Was hilft: ${hints.join('; ')}.`, `What helps: ${hints.join('; ')}.`));
  return parts.join(' ');
}
