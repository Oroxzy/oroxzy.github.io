// Einrasten der Öffnungen beim Ziehen im Wandbild (README «Snapping», R-P0-INT-001, R-P4-SNA-001…006).
//
// Zwei Fassungen wie in der Desktop-App, bewusst getrennt portiert:
//   • Vorschau (JavaScript des Wandbilds, Window1.SvgViewerScript): jsClamp → jsPlanSnap → jsClamp bei jeder Bewegung
//   • Übernahme beim Loslassen (Window1.UiFixSnapOpeningToPlanEdges + ClampOpeningToWallForDrag)
// Beide rechnen dieselbe Regel mit denselben auf 5 Nachkommastellen gerundeten Zahlen gegen den aktuellen Engine-Plan;
// die übernommene Lage ist immer die zuletzt gezeigte (Test: tests-snap.js, wie DragSim der .NET-Tests).
// Vorbild 1:1: tests/harness/Runner/UiSnapMirror.cs (C#-Spiegel beider Seiten, gegen das echte JavaScript geprüft).
//
// Pläne kommen als einfache Daten aus dem Rechen-Worker: { pieces: [{ e, m, k, x, y, w, h, row }],
// layouts: { [wallRow]: { mn, hj, vj, tf, sl, sh, sw, hl } } }  (MasonryWallPlan.Pieces / TryWallLayout).
import { positiveNumber, typeMatches } from './catalog.js';
import { isAutoMaterial, isOpeningKind, isWallKind, joints, materialAllowedByWallThickness, wallThickness } from './settings.js';
import { numberOrFallback } from './catalog.js';

// Window1.MinimumLintelBearingM / PreferredLintelBearingM / MinimumPracticalCutHeightM / UiFixOpeningMinSizeM / Boni
export const BEARING = 0.12;
export const PREFERRED_BEARING = 0.15;
export const MIN_CUT_HEIGHT = 0.04;
export const MIN_SIZE = 0.10;
export const BONUS_X = 0.08;
export const BONUS_Y = 0.25;
export const MATCH_TOL = 0.0011;
export const TIE_TOL = 0.00002;
export const LINTEL_COURSE_TOLERANCE = 0.0006;
export const LINTEL_MINIMUM_REACH = 0.005;

const abs = Math.abs;
/** Xojo Round / C# MidpointRounding.AwayFromZero */
const roundAway = (v) => (v < 0 ? -Math.round(-v) : Math.round(v));

// ------------------------------------------------------------------ Zahlen wie Window1

/** Window1.UiFixSvgPreciseNumber: höchstens 5 Nachkommastellen, ohne Nullen am Ende */
export function precise(v) {
  let t = v.toFixed(5);
  if (t.includes('.')) t = t.replace(/0+$/, '').replace(/\.+$/, '');
  if (t === '' || t === '-0') t = '0';
  return t;
}
export const p5 = (v) => Number(precise(v));
/** JS des Wandbilds: n5(v) */
export const n5 = (v) => Math.floor(v * 100000 + 0.5) / 100000;

/** Window1.UiFixGeometryCellText: mindestens 3, höchstens 5 Nachkommastellen */
export function cellText(v) {
  let t = v.toFixed(5);
  if (t === '-0.00000') t = '0.00000';
  const sep = t.indexOf('.');
  if (sep < 0) return t;
  while (t.length > sep + 4 && t.endsWith('0')) t = t.slice(0, -1);
  return t;
}

function addUnique(values, v) {
  for (const e of values) if (abs(e - v) <= 0.00005) return;
  values.push(v);
}

function nearest(v, values, lo, hi) {
  let found = false, best = 0, result = v;
  for (const c of values) {
    if (c >= lo - 0.000001 && c <= hi + 0.000001) {
      const d = abs(c - v);
      if (!found || d < best) { found = true; best = d; result = c; }
    }
  }
  return found ? result : null;
}

const inList = (v, values) => values.some((c) => abs(c - v) <= MATCH_TOL);

// ------------------------------------------------------------------ Geometrie

const geo = (row) => ({ x: numberOrFallback(row.x, 0), y: numberOrFallback(row.y, 0), w: positiveNumber(row.width, 0), h: positiveNumber(row.height, 0) });

function intersectionArea(ax, ay, aw, ah, bx, by, bw, bh) {
  const ix = Math.max(ax, bx), iy = Math.max(ay, by), ir = Math.min(ax + aw, bx + bw), it = Math.min(ay + ah, by + bh);
  if (ir <= ix || it <= iy) return 0;
  return (ir - ix) * (it - iy);
}

/** Window1.WallRowForOpening: Wand mit der grössten Überdeckung, bei Gleichstand die erste */
export function wallRowForOpening(geometry, ox, oy, ow, oh) {
  let bestRow = -1, bestArea = 0;
  geometry.forEach((row, i) => {
    if (!isWallKind(row.kind)) return;
    const g = geo(row);
    if (g.w > 0 && g.h > 0) {
      const area = intersectionArea(g.x, g.y, g.w, g.h, ox, oy, ow, oh);
      if (area > bestArea) { bestArea = area; bestRow = i; }
    }
  });
  return bestRow;
}

function pieceWallRow(project, p) {
  if (p.row >= 0 && p.row < project.geometry.length && isWallKind(project.geometry[p.row].kind)) return p.row;
  return wallRowForOpening(project.geometry, p.x, p.y, p.w, p.h);
}

const isStonePiece = (p) => p && String(p.e ?? '').trim().toLowerCase() === 'stein' && p.w > 0 && p.h > 0;

function pieceOnWall(project, p, wallRow, wx, wy, ww, wh) {
  if (!p || wallRow < 0) return false;
  if (pieceWallRow(project, p) !== wallRow) return false;
  const tol = 0.0015;
  return p.x >= wx - tol && p.x + p.w <= wx + ww + tol && p.y >= wy - tol && p.y + p.h <= wy + wh + tol;
}

// ------------------------------------------------------------------ Kandidaten aus dem Plan (Window1.UiFix…)

/** Window1.UiFixPlanCourseGrid: Schichtunterkanten/-oberkanten der regulären Schichten */
export function planCourseGrid(plan, project, wallRow, wx, wy, ww, wh) {
  const cb = [], ct = [];
  if (!plan || wallRow < 0 || ww <= 0 || wh <= 0) return { cb, ct, ok: false };
  const lintels = plan.pieces.filter((p) => String(p.e ?? '').trim().toLowerCase() === 'sturz' && p.w > 0 && p.h > 0 && pieceWallRow(project, p) === wallRow);
  const touchM = 0.0305;
  const rowBottoms = [], rowTops = [], touchBottoms = [], touchTops = [];
  for (const piece of plan.pieces) {
    if (!isStonePiece(piece) || !pieceOnWall(project, piece, wallRow, wx, wy, ww, wh)) continue;
    const pieceTop = piece.y + piece.h;
    let touches = false;
    for (const l of lintels) {
      const overlap = Math.min(piece.x + piece.w, l.x + l.w) - Math.max(piece.x, l.x);
      if (overlap > 0.001 && piece.y < l.y + l.h + touchM && pieceTop > l.y - touchM) { touches = true; break; }
    }
    if (touches) { touchBottoms.push(piece.y); touchTops.push(pieceTop); continue; }
    let rowIndex = -1;
    for (let i = 0; i < rowBottoms.length; i++) if (abs(rowBottoms[i] - piece.y) <= 0.0002) { rowIndex = i; break; }
    if (rowIndex < 0) { rowBottoms.push(piece.y); rowTops.push(pieceTop); }
    else if (pieceTop > rowTops[rowIndex]) rowTops[rowIndex] = pieceTop;
  }
  const layout = plan.layouts ? plan.layouts[wallRow] : null;
  const stoneHeight = layout ? layout.sh : 0, bedJoint = layout ? layout.vj : 0, topFill = layout ? layout.tf : 0;
  const canFill = stoneHeight > 0 && bedJoint > 0;
  const pitch = stoneHeight + bedJoint;
  let lastTop = wy - 1;
  while (rowBottoms.length > 0) {
    let lowest = 0;
    for (let i = 1; i < rowBottoms.length; i++) if (rowBottoms[i] < rowBottoms[lowest]) lowest = i;
    if (rowBottoms[lowest] >= lastTop - 0.0002) {
      if (canFill && cb.length > 0) {
        const gap = rowBottoms[lowest] - lastTop;
        if (gap > bedJoint + touchM) {
          const fill = roundAway((gap - bedJoint) / pitch);
          if (fill >= 1 && abs(gap - (fill * pitch + bedJoint)) <= 0.002) {
            for (let f = 0; f < fill; f++) {
              cb.push(lastTop + bedJoint);
              ct.push(lastTop + bedJoint + stoneHeight);
              lastTop = lastTop + bedJoint + stoneHeight;
            }
          }
        }
      }
      cb.push(rowBottoms[lowest]);
      ct.push(rowTops[lowest]);
      lastTop = rowTops[lowest];
    }
    rowBottoms.splice(lowest, 1);
    rowTops.splice(lowest, 1);
  }
  if (canFill && cb.length > 0) {
    const remaining = (wy + wh - topFill) - lastTop;
    if (remaining > touchM) {
      const fill = roundAway(remaining / pitch);
      if (fill >= 1 && abs(remaining - fill * pitch) <= 0.002) {
        for (let f = 0; f < fill; f++) {
          cb.push(lastTop + bedJoint);
          ct.push(lastTop + bedJoint + stoneHeight);
          lastTop = lastTop + bedJoint + stoneHeight;
        }
      } else {
        let regularCount = Math.floor((remaining - bedJoint - MIN_CUT_HEIGHT + 0.0005) / pitch);
        if (regularCount < 0) regularCount = 0;
        const compBottom = lastTop + regularCount * pitch + bedJoint;
        const compTop = wy + wh - topFill;
        const compHeight = compTop - compBottom;
        if (compHeight >= MIN_CUT_HEIGHT - 0.0005 && compHeight <= stoneHeight + 0.0005) {
          let found = false;
          for (let t = 0; t < touchBottoms.length; t++) {
            if (abs(touchBottoms[t] - compBottom) <= 0.0005 && abs(touchTops[t] - compTop) <= 0.001) { found = true; break; }
          }
          if (found) {
            for (let f = 0; f < regularCount; f++) {
              cb.push(lastTop + bedJoint);
              ct.push(lastTop + bedJoint + stoneHeight);
              lastTop = lastTop + bedJoint + stoneHeight;
            }
            cb.push(compBottom);
            ct.push(compTop);
            lastTop = compTop;
          }
        }
      }
    }
  }
  return { cb, ct, ok: cb.length > 0 };
}

/** Window1.UiFixPlanSnapCandidates: Leibungskanten nur von Steinen regulärer Schichten (R-P4-SNA-004) */
export function planSnapCandidates(plan, project, wallRow, wx, wy, ww, wh) {
  const grid = planCourseGrid(plan, project, wallRow, wx, wy, ww, wh);
  const sl = [], sr = [];
  if (!grid.ok) return { sl, sr, cb: grid.cb, ct: grid.ct, ok: false };
  const edgeTol = 0.0005;
  const wallRight = wx + ww;
  for (const piece of plan.pieces) {
    if (!isStonePiece(piece) || !pieceOnWall(project, piece, wallRow, wx, wy, ww, wh)) continue;
    let regular = false;
    for (let c = 0; c < grid.cb.length; c++) {
      if (abs(grid.cb[c] - piece.y) <= 0.0002) { regular = abs(piece.y + piece.h - grid.ct[c]) <= 0.001; break; }
    }
    if (!regular) continue;
    const pieceRight = piece.x + piece.w;
    if (pieceRight >= wx + BEARING - 0.000001 && pieceRight < wallRight - edgeTol) addUnique(sl, pieceRight);
    if (piece.x > wx + edgeTol && piece.x <= wallRight - BEARING + 0.000001) addUnique(sr, piece.x);
  }
  const round = (list) => list.map(p5);
  return { sl: round(sl), sr: round(sr), cb: round(grid.cb), ct: round(grid.ct), ok: true };
}

/** Window1.UiFixPlanBedJointM */
function planBedJointM(plan, project, wallRow) {
  const j = joints(project.settings);
  const minJoint = j.normalMin / 1000, maxJoint = Math.max(j.normalMax / 1000, minJoint);
  let bed = j.normalTarget / 1000;
  const layout = plan && wallRow >= 0 && plan.layouts ? plan.layouts[wallRow] : null;
  if (layout) bed = layout.vj;
  return p5(Math.min(Math.max(bed, minJoint), maxJoint));
}

/** Window1.UiFixLintelTopGapRange */
function lintelTopGapRange(project) {
  const s = project.settings;
  const j = joints(s);
  if (!s.topFill) return { tf: false, tn: 0, tx: 0 };
  let topMaximumMm = j.topFillMax;
  if (j.top > 0) topMaximumMm = Math.min(topMaximumMm, j.top);
  return { tf: true, tn: p5(j.topFillMin / 1000), tx: p5(topMaximumMm / 1000) };
}

/** Window1.UiFixPlanLintelSnapValues: verlangte Sturzbreite = Wandstärke bzw. Breite des Hauptsteins */
function planLintelWidthMm(plan, project, wallRow) {
  const layout = plan && wallRow >= 0 && plan.layouts ? plan.layouts[wallRow] : null;
  const stoneWidthMm = layout ? layout.sw * 1000 : 0;
  const selected = wallThickness(project.settings);
  return selected > 0 ? selected : stoneWidthMm;
}

function lintelCandidates(project, requiredWidthMm) {
  return project.materials.filter((row) => row.active && typeMatches(row.type, 'Sturz') && materialAllowedByWallThickness(project.settings, row.widthMm))
    .filter((row) => {
      const widthMm = positiveNumber(row.widthMm, 0);
      return requiredWidthMm <= 0 || (widthMm > 0 && abs(widthMm - requiredWidthMm) <= 1);
    });
}

const nameMatches = (row, clean) => row.name.trim().toLowerCase() === clean.toLowerCase() || (row.article || '').trim().toLowerCase() === clean.toLowerCase();

/** Sturztabelle der Öffnung für die Vorschau (Window1.UiFixSvgOpeningLintelFields): [[Länge, Höhe] m], auto */
export function lintelTable(project, requestedName, requiredWidthMm) {
  const auto = isAutoMaterial(requestedName);
  const clean = String(requestedName ?? '').trim();
  const table = [];
  for (const row of lintelCandidates(project, requiredWidthMm)) {
    const entry = [p5(positiveNumber(row.lengthMm, 0) / 1000), p5(positiveNumber(row.heightMm, 0) / 1000)];
    if (auto) table.push(entry);
    else if (nameMatches(row, clean)) return { lt: [entry], la: false };
  }
  return { lt: table, la: auto };
}

/** Window1.UiFixLintelHeightMForOpening: Höhe des Sturzes, den die Engine für diese Öffnungsbreite wählen würde */
export function lintelHeightM(project, openingW, requestedName, requiredWidthMm) {
  if (openingW <= 0) return 0;
  const minLen = openingW + BEARING * 2, prefLen = openingW + PREFERRED_BEARING * 2;
  const auto = isAutoMaterial(requestedName);
  const clean = String(requestedName ?? '').trim();
  let bestHeightMm = 0, bestScore = 999999999999;
  for (const row of lintelCandidates(project, requiredWidthMm)) {
    const lengthM = positiveNumber(row.lengthMm, 0) / 1000;
    const heightMm = positiveNumber(row.heightMm, 0);
    if (!auto) {
      if (nameMatches(row, clean)) return lengthM >= minLen - 0.0005 ? heightMm / 1000 : 0;
    } else if (lengthM >= minLen) {
      const score = lengthM >= prefLen ? lengthM - prefLen : 1000 + (prefLen - lengthM);
      if (score < bestScore) { bestScore = score; bestHeightMm = heightMm; }
    }
  }
  return bestHeightMm / 1000;
}

// ------------------------------------------------------------------ Sturzregel (Port von OpeningLayoutLintelVerticalFits)

function lintelMortarOnly(cb, ct, n, y0, y1, minJoint) {
  const tol = 0.00001;
  const lh = y1 - y0;
  let overlap = 0;
  for (let c = 0; c < n; c++) {
    if (ct[c] > y0 + tol && cb[c] < y1 - tol) {
      overlap++;
      if ((ct[c] - cb[c]) - lh >= MIN_CUT_HEIGHT + minJoint - tol) return false;
    }
  }
  return overlap > 0;
}

/** Window1.UiFixLintelZoneForCourse: Zonentyp 0..3 oder null (die Engine verwirft diese Sturzlage) */
function lintelZoneForCourse(c0, c1, previousTop, nextBottom, hasNext, y0, y1, bedJoint, minJoint, lintelJointMax, mortarOnly) {
  const tol = 0.00001;
  const cut = MIN_CUT_HEIGHT;
  if (c1 <= y0 - minJoint + tol || c0 >= y1 + minJoint - tol) return 0;
  if (mortarOnly) {
    if (c1 <= y0 + tol) return null;
    if (c0 >= y1 - tol) return null;
    if (previousTop <= y0 + tol) {
      const under = y0 - previousTop;
      if (under > 0.5) return null;
      if (under < minJoint - tol || under > lintelJointMax + tol) return null;
    }
    if (hasNext && nextBottom >= y1 - tol) {
      const over = nextBottom - y1;
      if (over < minJoint - tol || over > lintelJointMax + tol) return null;
    }
    return 2;
  }
  if (c1 <= y0 + LINTEL_COURSE_TOLERANCE) return null;
  if (c0 >= y1 - LINTEL_COURSE_TOLERANCE) return null;
  const stripJoint = Math.min(Math.max(bedJoint, minJoint), lintelJointMax);
  let z0 = c0, z1 = c1, blockedFromBottom = false;
  if (c0 >= y0 - tol) {
    if (previousTop <= y0 - minJoint + tol && y0 - previousTop > lintelJointMax + tol && y0 - previousTop <= 0.5) return null;
    blockedFromBottom = true;
  } else if (y0 - c0 >= cut + minJoint - tol) {
    if (c1 - y0 < LINTEL_MINIMUM_REACH - 0.00005) return null;
    let under = stripJoint;
    if (y0 - under - c0 < cut) under = y0 - c0 - cut;
    z0 = y0 - under;
  } else if (y0 - previousTop >= minJoint - tol && y0 - previousTop <= lintelJointMax + tol) {
    blockedFromBottom = true;
  } else return null;
  if (c1 <= y1 + tol) {
    if (hasNext && nextBottom >= y1 + minJoint - tol && nextBottom - y1 > lintelJointMax + tol) return null;
  } else if (hasNext && nextBottom - y1 <= lintelJointMax + tol) {
    z1 = c1;
  } else if (c1 - y1 - minJoint >= cut - tol) {
    if (!blockedFromBottom) return null;
    if (y1 - c0 < LINTEL_MINIMUM_REACH - 0.00005) return null;
    let over = stripJoint;
    if (c1 - y1 - over < cut) over = c1 - y1 - cut;
    z1 = y1 + over;
  } else return null;
  if (z0 <= c0 + tol && z1 >= c1 - tol) return 2;
  if (z1 >= c1 - tol) return 1;
  if (z0 <= c0 + tol) return 3;
  return null;
}

function lintelVerticalFits(cb, ct, n, wallBottom, wallTop, y0, y1, bedJoint, minJoint, lintelJointMax, topFill, topGapMin, topGapMax) {
  if (n <= 0) return false;
  const mortarOnly = lintelMortarOnly(cb, ct, n, y0, y1, minJoint);
  let topZone = 0;
  for (let c = 0; c < n; c++) {
    const previousTop = c > 0 ? ct[c - 1] : wallBottom - 1;
    const nextBottom = c < n - 1 ? cb[c + 1] : wallTop + 1;
    const zone = lintelZoneForCourse(cb[c], ct[c], previousTop, nextBottom, c < n - 1, y0, y1, bedJoint, minJoint, lintelJointMax, mortarOnly);
    if (zone === null) return false;
    if (c === n - 1) topZone = zone;
  }
  if (cb[n - 1] < y1 + minJoint - 0.00001 && (topZone === 1 || topZone === 2)) {
    const topGap = wallTop - y1;
    if (topFill) return topGap >= topGapMin - 0.00005 && topGap <= topGapMax + 0.00005;
    return abs(topGap) <= 0.0001;
  }
  return true;
}

/** Window1.UiFixLintelTopCandidates: gültige Öffnungsoberkanten nach der Sturzregel */
export function lintelTopCandidates(w, lintelHeight) {
  const cb = w.cb, ct = w.ct;
  const top = [];
  const wallTop = w.y + w.h;
  const eps = 0.000001;
  const n = Math.min(cb.length, ct.length);
  if (lintelHeight <= 0) {
    for (let k = 0; k < n; k++) top.push(cb[k]);
    top.push(wallTop);
    return top;
  }
  const minJoint = p5(w.jmin);
  const lintelJointMax = Math.max(p5(w.ljm), minJoint);
  for (let k = 0; k < n; k++) {
    const standardTop = ct[k] - lintelHeight;
    let candidate = null;
    if (lintelVerticalFits(cb, ct, n, w.y, wallTop, standardTop, standardTop + lintelHeight, w.bj, minJoint, lintelJointMax, w.tf, w.tn, w.tx)) candidate = standardTop;
    else if (k >= 1 && k <= n - 2) {
      let below = k;
      while (below >= 1) {
        if ((cb[k + 1] - ct[below - 1]) - lintelHeight >= 2 * minJoint - eps) break;
        below--;
      }
      if (below >= 1) {
        let mortarTop = ct[below - 1] + ((cb[k + 1] - ct[below - 1]) - lintelHeight) / 2;
        mortarTop = Math.floor(mortarTop * 100000 + 0.5) / 100000;
        if (lintelVerticalFits(cb, ct, n, w.y, wallTop, mortarTop, mortarTop + lintelHeight, w.bj, minJoint, lintelJointMax, w.tf, w.tn, w.tx)) candidate = mortarTop;
      }
    }
    if (candidate !== null && candidate + lintelHeight <= wallTop + eps) addUnique(top, candidate);
  }
  addUnique(top, wallTop);
  return top;
}

/**
 * Snap-Daten einer Wand aus einem Plan (Window1.UiFixSvgWallSnapFields): Wandmass, Leibungskanten sl/sr,
 * Schichtkanten cb/ct, Fugen, Deckenfuge, verlangte Sturzbreite; alle Zahlen mit 5 Nachkommastellen.
 */
export function buildWall(plan, project, wallRow) {
  const g = geo(project.geometry[wallRow]);
  const j = joints(project.settings);
  const w = { row: wallRow, x: g.x, y: g.y, w: g.w, h: g.h, sl: [], sr: [], cb: [], ct: [], jmin: j.normalMin / 1000, ljm: j.lintel / 1000 };
  if (plan) {
    const c = planSnapCandidates(plan, project, wallRow, w.x, w.y, w.w, w.h);
    w.sl = c.sl; w.sr = c.sr; w.cb = c.cb; w.ct = c.ct;
  }
  w.lintelWidthMm = planLintelWidthMm(plan, project, wallRow);
  w.bj = planBedJointM(plan, project, wallRow);
  Object.assign(w, lintelTopGapRange(project));
  w.x = p5(w.x); w.y = p5(w.y); w.w = p5(w.w); w.h = p5(w.h);
  return w;
}

/** Window1.SvgWallsArray: die Wand, wie sie das Wandbild-JavaScript bekommt (alle Zahlen 5-stellig) */
export function toJsWall(w) {
  return {
    ...w,
    x: p5(w.x), y: p5(w.y), w: p5(w.w), h: p5(w.h), jmin: p5(w.jmin), ljm: p5(w.ljm), bj: p5(w.bj), tn: p5(w.tn), tx: p5(w.tx),
    sl: w.sl.map(p5), sr: w.sr.map(p5), cb: w.cb.map(p5), ct: w.ct.map(p5),
  };
}

// ------------------------------------------------------------------ Übernahme beim Loslassen (Xojo-Seite)

function candidateWins(hasBest, score, bothEdges, position, bestScore, bestBothEdges, bestPosition) {
  if (!hasBest) return true;
  if (score < bestScore - TIE_TOL) return true;
  if (score > bestScore + TIE_TOL) return false;
  if (bothEdges !== bestBothEdges) return bothEdges;
  if (score !== bestScore) return score < bestScore;
  return position < bestPosition;
}

/** Window1.UiFixSnapOpeningToPlanEdges: o = { x, y, w, h } wird angepasst; false ohne Snap-Daten */
export function snapOpeningToPlanEdges(w, project, materialName, dragMode, o) {
  if (!w || o.w <= 0 || o.h <= 0 || w.cb.length === 0) return false;
  const bottomCandidates = [...w.cb];
  addUnique(bottomCandidates, w.y);
  const far = 999999, eps = 0.00002;
  const wallRight = w.x + w.w, wallTop = w.y + w.h;
  let left = o.x, right = o.x + o.w, bottom = o.y, top = o.y + o.h;
  const all = dragMode === 'all';
  if (dragMode === 'move') {
    const width = p5(right - left), height = p5(top - bottom);
    let lowestLeft = w.x + BEARING, highestLeft = wallRight - BEARING - width;
    if (highestLeft < lowestLeft) { lowestLeft = w.x; highestLeft = wallRight - width; }
    let hasX = false, bestXBoth = false, bestX = left, bestXRight = right, bestXScore = 0;
    for (const face of w.sl) {
      if (face >= lowestLeft - eps && face <= highestLeft + eps) {
        let score = abs(face - left);
        let candidateRight = face + width;
        const snapped = nearest(candidateRight, w.sr, candidateRight - MATCH_TOL, candidateRight + MATCH_TOL);
        const both = snapped !== null;
        if (both) candidateRight = snapped;
        else score += BONUS_X;
        if (candidateWins(hasX, score, both, face, bestXScore, bestXBoth, bestX)) { hasX = true; bestX = face; bestXRight = candidateRight; bestXScore = score; bestXBoth = both; }
      }
    }
    for (const face of w.sr) {
      const candidateLeft = face - width;
      if (candidateLeft >= lowestLeft - eps && candidateLeft <= highestLeft + eps && !inList(candidateLeft, w.sl)) {
        const score = abs(candidateLeft - left) + BONUS_X;
        if (candidateWins(hasX, score, false, candidateLeft, bestXScore, bestXBoth, bestX)) { hasX = true; bestX = candidateLeft; bestXRight = face; bestXScore = score; bestXBoth = false; }
      }
    }
    const lh = lintelHeightM(project, width, materialName, w.lintelWidthMm);
    const topCandidates = lintelTopCandidates(w, lh);
    let hasY = false, bestYBoth = false, bestY = bottom, bestYTop = top, bestYScore = 0;
    for (const candidateBottom of bottomCandidates) {
      let candidateTop = candidateBottom + height;
      if (candidateBottom >= w.y - eps && candidateTop <= wallTop + MATCH_TOL) {
        let score = abs(candidateBottom - bottom);
        let usable = true;
        const snapped = nearest(candidateTop, topCandidates, candidateTop - MATCH_TOL, candidateTop + MATCH_TOL);
        const valid = snapped !== null;
        if (valid) candidateTop = snapped;
        else {
          score += BONUS_Y;
          if (candidateTop > wallTop + eps) usable = false;
          else if (lh > 0 && candidateTop + lh > wallTop + eps) usable = false;
        }
        if (usable && candidateWins(hasY, score, valid, candidateBottom, bestYScore, bestYBoth, bestY)) { hasY = true; bestY = candidateBottom; bestYTop = candidateTop; bestYScore = score; bestYBoth = valid; }
      }
    }
    if (hasX) { left = bestX; right = bestXRight; }
    if (hasY) { bottom = bestY; top = bestYTop; }
  } else {
    let v;
    if (all || dragMode.includes('left')) { v = nearest(left, w.sl, -far, right - MIN_SIZE); if (v !== null) left = v; }
    if (all || dragMode.includes('right')) { v = nearest(right, w.sr, left + MIN_SIZE, far); if (v !== null) right = v; }
    if (all || dragMode.includes('bottom')) { v = nearest(bottom, bottomCandidates, w.y, top - MIN_SIZE); if (v !== null) bottom = v; }
    if (all || dragMode.includes('top')) {
      const tops = lintelTopCandidates(w, lintelHeightM(project, right - left, materialName, w.lintelWidthMm));
      v = nearest(top, tops, bottom + MIN_SIZE, far);
      if (v !== null) top = v;
    }
  }
  if (right - left >= MIN_SIZE - 0.00001) { o.x = left; o.w = right - left; }
  if (top - bottom >= MIN_SIZE - 0.00001) { o.y = bottom; o.h = top - bottom; }
  return true;
}

/** Window1.ClampOpeningLintelBearingForDrag */
function clampBearing(mode, wallX, wallW, o) {
  if (wallW <= 0 || o.w <= 0) return;
  const minL = wallX + BEARING, maxR = wallX + wallW - BEARING, maxW = maxR - minL;
  if (maxW < MIN_SIZE) return;
  let l = o.x, r = o.x + o.w;
  if (r - l > maxW) { if (mode.includes('left')) l = r - maxW; else r = l + maxW; }
  if (mode.includes('left')) { if (l < minL) l = minL; }
  else if (mode.includes('right')) { if (r > maxR) r = maxR; }
  else {
    if (l < minL) { r += minL - l; l = minL; }
    if (r > maxR) { l -= r - maxR; r = maxR; }
  }
  if (l < minL) l = minL;
  if (r > maxR) r = maxR;
  if (r - l < MIN_SIZE) { if (mode.includes('left')) l = r - MIN_SIZE; else r = l + MIN_SIZE; }
  o.x = l; o.w = r - l;
}

/** Window1.ClampOpeningToWall */
export function clampToWall(project, o) {
  const wallRow = wallRowForOpening(project.geometry, o.x, o.y, o.w, o.h);
  if (o.w < MIN_SIZE) o.w = MIN_SIZE;
  if (o.h < MIN_SIZE) o.h = MIN_SIZE;
  if (wallRow < 0) return;
  const g = geo(project.geometry[wallRow]);
  if (g.w <= 0 || g.h <= 0) return;
  if (o.w > g.w) o.w = g.w;
  if (o.h > g.h) o.h = g.h;
  if (o.x < g.x) o.x = g.x;
  if (o.y < g.y) o.y = g.y;
  if (o.x + o.w > g.x + g.w) o.x = g.x + g.w - o.w;
  if (o.y + o.h > g.y + g.h) o.y = g.y + g.h - o.h;
  clampBearing('move', g.x, g.w, o);
}

/** Window1.ClampOpeningToWallForDrag */
export function clampToWallForDrag(project, mode, o) {
  if (mode === 'move' || mode === '') { clampToWall(project, o); return; }
  const wallRow = wallRowForOpening(project.geometry, o.x, o.y, o.w, o.h);
  if (o.w < MIN_SIZE) o.w = MIN_SIZE;
  if (o.h < MIN_SIZE) o.h = MIN_SIZE;
  if (wallRow < 0) return;
  const g = geo(project.geometry[wallRow]);
  if (g.w <= 0 || g.h <= 0) return;
  let l = o.x, r = o.x + o.w, b = o.y, t = o.y + o.h;
  const wr = g.x + g.w, wt = g.y + g.h;
  if (mode.includes('left')) { if (l < g.x) l = g.x; if (r > wr) r = wr; if (l > r - MIN_SIZE) l = r - MIN_SIZE; }
  else if (mode.includes('right')) { if (r > wr) r = wr; if (l < g.x) l = g.x; if (r < l + MIN_SIZE) r = l + MIN_SIZE; }
  if (mode.includes('bottom')) { if (b < g.y) b = g.y; if (t > wt) t = wt; if (b > t - MIN_SIZE) b = t - MIN_SIZE; }
  else if (mode.includes('top')) { if (t > wt) t = wt; if (b < g.y) b = g.y; if (t < b + MIN_SIZE) t = b + MIN_SIZE; }
  o.x = l; o.y = b; o.w = r - l; o.h = t - b;
  clampBearing(mode, g.x, g.w, o);
}

// ------------------------------------------------------------------ Vorschau beim Ziehen (JavaScript des Wandbilds)

function nearestOf(v, arr, lo, hi) {
  let best = null, dist = 0;
  if (!arr) return null;
  for (const x of arr) {
    if (lo !== null && x < lo - 0.000001) continue;
    if (hi !== null && x > hi + 0.000001) continue;
    const d = abs(x - v);
    if (best === null || d < dist) { best = x; dist = d; }
  }
  return best;
}

/** lintelH(wd) mit active.lt / active.la */
export function jsLintelH(lt, la, wd) {
  if (!lt || lt.length < 1) return 0;
  const minL = wd + BEARING * 2, prefL = wd + PREFERRED_BEARING * 2;
  if (!la) return lt[0][0] >= minL - 0.0005 ? lt[0][1] : 0;
  let best = 0, bs = 999999999999;
  for (const e of lt) {
    const L = e[0];
    if (L >= minL) {
      const sc = L >= prefL ? L - prefL : 1000 + (prefL - L);
      if (sc < bs) { bs = sc; best = e[1]; }
    }
  }
  return best;
}

function addU(arr, v) {
  for (const x of arr) if (abs(x - v) <= 0.00005) return;
  arr.push(v);
}

function lzone(c0, c1, pt, nb, hn, y0, y1, sj, jm, lm, mo) {
  const e = 0.00001, cut = MIN_CUT_HEIGHT, lg = LINTEL_COURSE_TOLERANCE, lr = LINTEL_MINIMUM_REACH;
  let u;
  if (c1 <= y0 - jm + e || c0 >= y1 + jm - e) return 0;
  if (mo) {
    if (c1 <= y0 + e || c0 >= y1 - e) return -1;
    if (pt <= y0 + e) { u = y0 - pt; if (u > 0.5 || u < jm - e || u > lm + e) return -1; }
    if (hn && nb >= y1 - e) { u = nb - y1; if (u < jm - e || u > lm + e) return -1; }
    return 2;
  }
  if (c1 <= y0 + lg || c0 >= y1 - lg) return -1;
  let z0 = c0, z1 = c1, bl = false;
  if (c0 >= y0 - e) { if (pt <= y0 - jm + e && y0 - pt > lm + e && y0 - pt <= 0.5) return -1; bl = true; }
  else if (y0 - c0 >= cut + jm - e) { if (c1 - y0 < lr - 0.00005) return -1; u = sj; if (y0 - u - c0 < cut) u = y0 - c0 - cut; z0 = y0 - u; }
  else if (y0 - pt >= jm - e && y0 - pt <= lm + e) bl = true;
  else return -1;
  if (c1 <= y1 + e) { if (hn && nb >= y1 + jm - e && nb - y1 > lm + e) return -1; }
  else if (hn && nb - y1 <= lm + e) z1 = c1;
  else if (c1 - y1 - jm >= cut - e) { if (!bl) return -1; if (y1 - c0 < lr - 0.00005) return -1; u = sj; if (c1 - y1 - u < cut) u = c1 - y1 - cut; z1 = y1 + u; }
  else return -1;
  if (z0 <= c0 + e && z1 >= c1 - e) return 2;
  if (z1 >= c1 - e) return 1;
  if (z0 <= c0 + e) return 3;
  return -1;
}

function lfits(w, y0, y1) {
  const cb = w.cb, ct = w.ct;
  const cn = Math.min(cb.length, ct.length);
  if (cn < 1) return false;
  const e = 0.00001;
  const jm = w.jmin > 0 ? w.jmin : 0.008;
  const lm = Math.max(w.ljm > 0 ? w.ljm : 0.03, jm);
  const sj = Math.min(Math.max(w.bj > 0 ? w.bj : 0.01, jm), lm);
  const cut = MIN_CUT_HEIGHT, wt = w.y + w.h, lh = y1 - y0;
  let oc = 0, mo = true, k;
  for (k = 0; k < cn; k++) {
    if (ct[k] > y0 + e && cb[k] < y1 - e) { oc++; if ((ct[k] - cb[k]) - lh >= cut + jm - e) { mo = false; break; } }
  }
  if (oc < 1) mo = false;
  let tz = 0;
  for (k = 0; k < cn; k++) {
    const z = lzone(cb[k], ct[k], k > 0 ? ct[k - 1] : w.y - 1, k < cn - 1 ? cb[k + 1] : wt + 1, k < cn - 1, y0, y1, sj, jm, lm, mo);
    if (z < 0) return false;
    if (k === cn - 1) tz = z;
  }
  if (cb[cn - 1] < y1 + jm - e && (tz === 1 || tz === 2)) {
    const tg = wt - y1;
    if (w.tf) return tg >= w.tn - 0.00005 && tg <= w.tx + 0.00005;
    return abs(tg) <= 0.0001;
  }
  return true;
}

/** topCands(w, lh) */
export function jsTopCands(w, lh) {
  const o = [];
  const cb = w.cb, ct = w.ct;
  const n = Math.min(cb.length, ct.length);
  const wt = w.y + w.h, e = 0.000001;
  const jm = w.jmin > 0 ? w.jmin : 0.008;
  if (!(lh > 0)) { for (let k = 0; k < n; k++) o.push(cb[k]); o.push(wt); return o; }
  for (let k = 0; k < n; k++) {
    const ts = ct[k] - lh;
    let t = null;
    if (lfits(w, ts, ts + lh)) t = ts;
    else if (k >= 1 && k <= n - 2) {
      let m = k;
      while (m >= 1 && (cb[k + 1] - ct[m - 1]) - lh < 2 * jm - e) m--;
      if (m >= 1) {
        let tm = ct[m - 1] + ((cb[k + 1] - ct[m - 1]) - lh) / 2;
        tm = Math.floor(tm * 100000 + 0.5) / 100000;
        if (lfits(w, tm, tm + lh)) t = tm;
      }
    }
    if (t !== null && t + lh <= wt + e) addU(o, t);
  }
  addU(o, wt);
  return o;
}

function better(sc, both, pos, bs, bb, bp) {
  const t = TIE_TOL;
  if (sc < bs - t) return true;
  if (sc > bs + t) return false;
  if (both !== bb) return both;
  if (sc !== bs) return sc < bs;
  return pos < bp;
}

/** planSnap(g, mode): g = { x, y, w, h } wird angepasst; false ohne Snap-Daten */
export function jsPlanSnap(w, lt, la, g, mode) {
  if (!w) return false;
  if (w.sl.length + w.sr.length + w.cb.length < 1) return false;
  const mn = MIN_SIZE, bear = BEARING, e = 0.00002;
  const wallR = w.x + w.w, wallT = w.y + w.h;
  const l = g.x, r = g.x + g.w, b = g.y, t = g.y + g.h;
  const bc = [...w.cb, w.y];
  let sc, x, y, m;
  if (mode === 'move') {
    const gw = n5(r - l), gh = n5(t - b);
    let lo = w.x + bear, hi = wallR - bear - gw;
    if (hi < lo) { lo = w.x; hi = wallR - gw; }
    let bx = null, bs = 0, br = 0, kx = 0;
    for (let i = 0; i < w.sl.length; i++) {
      x = w.sl[i];
      if (x < lo - e || x > hi + e) continue;
      m = nearestOf(x + gw, w.sr, x + gw - MATCH_TOL, x + gw + MATCH_TOL);
      sc = abs(x - l) + (m !== null ? 0 : BONUS_X);
      if (bx === null || better(sc, m !== null, x, bs, kx === 3, bx)) { bx = x; bs = sc; br = m !== null ? m : x + gw; kx = m !== null ? 3 : 1; }
    }
    for (let i = 0; i < w.sr.length; i++) {
      x = w.sr[i] - gw;
      if (x < lo - e || x > hi + e) continue;
      if (w.sl.some((v) => abs(v - x) <= MATCH_TOL)) continue;
      sc = abs(x - l) + BONUS_X;
      if (bx === null || better(sc, false, x, bs, kx === 3, bx)) { bx = x; bs = sc; br = w.sr[i]; kx = 2; }
    }
    if (bx !== null) { g.x = bx; g.w = br - bx; }
    const lh = jsLintelH(lt, la, gw);
    const tc = jsTopCands(w, lh);
    let by = null, ys = 0, bt = 0, ky = false;
    for (let i = 0; i < bc.length; i++) {
      y = bc[i];
      if (y < w.y - e) continue;
      const tp = y + gh;
      if (tp > wallT + MATCH_TOL) continue;
      m = nearestOf(tp, tc, tp - MATCH_TOL, tp + MATCH_TOL);
      if (m === null) { if (tp > wallT + e) continue; if (lh > 0 && tp + lh > wallT + e) continue; }
      sc = abs(y - b) + (m !== null ? 0 : BONUS_Y);
      if (by === null || better(sc, m !== null, y, ys, ky, by)) { by = y; ys = sc; bt = m !== null ? m : tp; ky = m !== null; }
    }
    if (by !== null) { g.y = by; g.h = bt - by; }
    return true;
  }
  if (mode.includes('left')) { const a = nearestOf(l, w.sl, null, r - mn); if (a !== null) { g.x = a; g.w = r - a; } }
  if (mode.includes('right')) { const c = nearestOf(r, w.sr, g.x + mn, null); if (c !== null) g.w = c - g.x; }
  if (mode.includes('bottom')) { const d = nearestOf(b, bc, w.y, t - mn); if (d !== null) { g.y = d; g.h = t - d; } }
  if (mode.includes('top')) { const f = nearestOf(t, jsTopCands(w, jsLintelH(lt, la, g.w)), g.y + mn, null); if (f !== null) g.h = f - g.y; }
  return true;
}

/** clamp(g, mode, start) */
export function jsClamp(w, g, mode, start) {
  const mn = MIN_SIZE;
  let bear = BEARING;
  if (w.w < bear * 2 + mn) bear = 0;
  const wallL = w.x + bear, wallR = w.x + w.w, wallRB = wallR - bear, wallT = w.y + w.h, startR = start.x + start.w, startT = start.y + start.h;
  if (mode === 'move') {
    let lo = wallL, hi = wallRB;
    if (g.w > hi - lo) { lo = w.x; hi = wallR; }
    if (g.x < lo) g.x = lo;
    if (g.y < w.y) g.y = w.y;
    if (g.x + g.w > hi) g.x = hi - g.w;
    if (g.y + g.h > wallT) g.y = wallT - g.h;
    return;
  }
  if (mode.includes('left')) { if (g.x < wallL) g.x = wallL; if (g.x > startR - mn) g.x = startR - mn; g.w = startR - g.x; }
  else if (mode.includes('right')) { if (g.w < mn) g.w = mn; if (g.x + g.w > wallRB) g.w = wallRB - g.x; }
  else { g.x = start.x; g.w = start.w; }
  if (mode.includes('bottom')) { if (g.y < w.y) g.y = w.y; if (g.y > startT - mn) g.y = startT - mn; g.h = startT - g.y; }
  else if (mode.includes('top')) { if (g.h < mn) g.h = mn; if (g.y + g.h > wallT) g.h = wallT - g.y; }
  else { g.y = start.y; g.h = start.h; }
  if (g.w < mn) { if (mode.includes('left')) { g.x = startR - mn; g.w = mn; } else g.w = mn; }
  if (g.h < mn) { if (mode.includes('bottom')) { g.y = startT - mn; g.h = mn; } else g.h = mn; }
}

/** Verschiebung anwenden wie die Zieh-Griffe (DragSim ApplyDelta) */
export function applyDelta(g, mode, dx, dy) {
  if (mode === 'move') { g.x += dx; g.y += dy; return; }
  if (mode.includes('left')) { g.x += dx; g.w -= dx; }
  if (mode.includes('right')) g.w += dx;
  if (mode.includes('bottom')) { g.y += dy; g.h -= dy; }
  if (mode.includes('top')) g.h += dy;
}

/**
 * Ein ganzer Zug wie in der Desktop-App: Vorschau (clamp, planSnap, clamp) und Übernahme beim Loslassen
 * (UiFixSnapOpeningToPlanEdges, ClampOpeningToWallForDrag). Liefert { preview, commit } in m.
 * snap: { wall, jsWall, lt, la } der Öffnungswand (prepareDrag) oder null (ohne Plan: nur klemmen).
 */
export function prepareDrag(plan, project, openingRow) {
  const cell = project.geometry[openingRow];
  const g = geo(cell);
  const wallRow = wallRowForOpening(project.geometry, g.x, g.y, g.w, g.h);
  if (wallRow < 0) return null;
  const wall = plan ? buildWall(plan, project, wallRow) : null;
  const jsWall = wall ? toJsWall(wall) : null;
  const table = wall ? lintelTable(project, cell.material, wall.lintelWidthMm) : { lt: [], la: true };
  const start = { x: p5(g.x), y: p5(g.y), w: p5(g.w), h: p5(g.h) };
  const wg = geo(project.geometry[wallRow]);
  const clampWall = jsWall || { x: p5(wg.x), y: p5(wg.y), w: p5(wg.w), h: p5(wg.h), sl: [], sr: [], cb: [] };
  return { openingRow, wallRow, wall, jsWall, clampWall, lt: table.lt, la: table.la, start, cell: { ...g } };
}

export function previewDrag(d, mode, dx, dy) {
  const g = { ...d.start };
  applyDelta(g, mode, dx, dy);
  jsClamp(d.clampWall, g, mode, d.start);
  const snapped = d.jsWall ? jsPlanSnap(d.jsWall, d.lt, d.la, g, mode) : false;
  jsClamp(d.clampWall, g, mode, d.start);
  return { g, snapped };
}

export function commitDrag(plan, project, d, mode, preview) {
  const cell = d.cell;
  const cx = n5(preview.x), cy = n5(preview.y), cw = n5(preview.w), ch = n5(preview.h);
  let l = cell.x, r = cell.x + cell.w, b = cell.y, t = cell.y + cell.h;
  if (mode === 'move') { l = cx; r = cx + cell.w; b = cy; t = cy + cell.h; }
  else {
    if (mode.includes('left')) l = cx;
    if (mode.includes('right')) r = cx + cw;
    if (mode.includes('bottom')) b = cy;
    if (mode.includes('top')) t = cy + ch;
  }
  const o = { x: l, y: b, w: Math.max(0.10, r - l), h: Math.max(0.10, t - b) };
  if (plan) {
    const commitWallRow = wallRowForOpening(project.geometry, o.x, o.y, o.w, o.h);
    if (commitWallRow >= 0) {
      const commitWall = commitWallRow === d.wallRow && d.wall ? d.wall : buildWall(plan, project, commitWallRow);
      snapOpeningToPlanEdges(commitWall, project, project.geometry[d.openingRow].material, mode, o);
    }
  }
  clampToWallForDrag(project, mode, o);
  return o;
}

/** Alle Öffnungen einer Geometrie gegen einen Plan einrasten (Window1.DebugSnapOpeningRowsToGrid, Modus «all»). */
export function snapAllOpenings(plan, project) {
  const walls = new Map();
  project.geometry.forEach((cell, row) => {
    if (!isOpeningKind(cell.kind)) return;
    const g = geo(cell);
    const o = { ...g };
    const wallRow = wallRowForOpening(project.geometry, o.x, o.y, o.w, o.h);
    if (wallRow >= 0 && o.w > 0 && o.h > 0) {
      if (!walls.has(wallRow)) walls.set(wallRow, buildWall(plan, project, wallRow));
      if (snapOpeningToPlanEdges(walls.get(wallRow), project, cell.material, 'all', o)) clampToWall(project, o);
    }
    cell.x = cellText(o.x); cell.y = cellText(o.y); cell.width = cellText(o.w); cell.height = cellText(o.h);
  });
}
