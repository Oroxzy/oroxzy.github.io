// Thin API around the transpiled engine (engine.js): build a request from plain data, run it, and turn the
// result into plain data. Used by the Web Worker (calc-worker.js), the Node tests and the parity check.
import {
  MasonryBackgroundCalculator,
  MasonryCalculationOptions,
  MasonryCalculationRequest,
  MasonryGeometrySnapshot,
  MasonryMaterialSnapshot,
} from "./engine.js?v=202612051811";
import { XRt, XSystem } from "./xrt.js?v=202612051811";

export const OPTION_FIELDS = [
  "AdjustJoints", "CalculationProfileName", "CompensationBottom", "FirstCourseHalf", "FirstCourseHalfSide",
  "NormalJointMaxMm", "NormalJointMinMm", "NormalJointTargetMm", "PerfectBond", "ShowOpeningMarkers",
  "AdjustedJointMaxMm", "LintelJointMaxMm", "BoundaryJointBottomMaxMm", "BoundaryJointLeftMaxMm",
  "BoundaryJointRightMaxMm", "BoundaryJointTopMaxMm", "TopFillJoint", "TopFillJointMaxMm", "TopFillJointMinMm",
  "TopFillJointTargetMm", "WallThicknessMm", "WallThicknessStrict",
];
const MATERIAL_FIELDS = [
  "Active", "Article", "GroupName", "Id", "JointMm", "LengthMm", "MassKg", "MaterialName", "MaterialType",
  "SourceLine", "WidthMm", "HeightMm",
];
const GEOMETRY_FIELDS = ["HeightM", "Kind", "MaterialName", "RowIndex", "WidthM", "XM", "YM"];

/** Default deadline of the desktop app (MasonryCalculationCoordinator): 30 s. */
export const DEFAULT_DEADLINE_US = 30000000.0;

function copyFields(target, source, fields) {
  for (const f of fields) {
    if (source[f] !== undefined && source[f] !== null) target[f] = source[f];
  }
  return target;
}

/**
 * Builds an engine request from plain data { RequestId, Options:{...}, Materials:[{...}], Geometry:[{...}] }
 * (the same shape as the parity dump of the .NET harness).
 */
export function buildRequest(data) {
  const request = new MasonryCalculationRequest();
  request.RequestId = data.RequestId ?? 1;
  request.CreatedMicroseconds = XSystem.Microseconds;
  request.Options = copyFields(new MasonryCalculationOptions(), data.Options ?? {}, OPTION_FIELDS);
  request.CancelReason = "";
  request.LastEngineDebugStatus = "";
  request.DebugProgressFileNativePath = "";
  request.DebugProgressRunLabel = "";
  request.CancelRequested = false;
  for (const m of data.Materials ?? []) request.Materials.Add(copyFields(new MasonryMaterialSnapshot(), m, MATERIAL_FIELDS));
  (data.Geometry ?? []).forEach((g, i) => {
    const item = copyFields(new MasonryGeometrySnapshot(), g, GEOMETRY_FIELDS);
    if (g.RowIndex === undefined) item.RowIndex = i;
    request.Geometry.Add(item);
  });
  return request;
}

/** Plain-data view of an engine result (same shape as the "res" part of the parity dump). */
export function resultToData(res) {
  const out = {
    StatusText: res.StatusText ?? "",
    StoneCount: res.StoneCount,
    LintelCount: res.LintelCount,
    MortarLiters: res.MortarLiters,
    NetAreaM2: res.NetAreaM2,
    TotalMassKg: res.TotalMassKg,
    Items: [],
    Pieces: [],
  };
  for (const it of res.RequiredItems.a) {
    out.Items.push([it?.MaterialName ?? "", it?.MaterialType ?? "", it?.QuantityText ?? "", it?.InfoText ?? ""]);
  }
  if (res.Plan != null) {
    for (const p of res.Plan.Pieces.a) {
      const cut = [];
      for (let i = 0; i < p.CutoutXMs.Count; i++) {
        cut.push(p.CutoutXMs.a[i], p.CutoutYMs.a[i], p.CutoutWidthsM.a[i], p.CutoutHeightsM.a[i]);
      }
      out.Pieces.push([p.ElementType ?? "", p.MaterialName ?? "", p.PieceKind ?? "", p.XM, p.YM, p.WidthM, p.HeightM, p.WallRow, cut]);
    }
  }
  return out;
}

/**
 * Runs one calculation synchronously. options.deadlineUs: engine deadline (default 30 s like the app);
 * options.onYield: called whenever the engine yields (about every 25 ms) - may set request.CancelRequested.
 */
export function calculate(data, options = {}) {
  const request = buildRequest(data);
  const duration = options.deadlineUs ?? DEFAULT_DEADLINE_US;
  request.DeadlineDurationMicroseconds = duration;
  request.DeadlineMicroseconds = duration > 0 ? XSystem.Microseconds + duration : 0;
  const prevHook = XSystem.YieldHook;
  if (options.onYield) XSystem.YieldHook = () => options.onYield(request);
  const t0 = XSystem.Microseconds;
  let res, error = null;
  try {
    res = MasonryBackgroundCalculator.Calculate(request);
  } catch (e) {
    error = e;
  } finally {
    XSystem.YieldHook = prevHook;
  }
  const ms = (XSystem.Microseconds - t0) / 1000;
  if (error) return { error: (error.name || "Error") + ": " + error.message, stack: error.stack, ms, cancelReason: request.CancelReason };
  return { result: resultToData(res), ms, cancelled: request.CancelRequested, cancelReason: request.CancelReason };
}

/**
 * Plan eines Ergebnisses als einfache Daten für das Einrasten (snap.js): { pieces, layouts }.
 * layouts[wallRow] = MasonryWallPlan.TryWallLayout (Hauptstein, Fugen, Deckenfuge, Steinmasse in m).
 */
export function planData(res, geometry) {
  const plan = res && res.Plan;
  if (!plan) return null;
  const pieces = plan.Pieces.a.map((p) => {
    const piece = { e: p.ElementType, m: p.MaterialName, k: p.PieceKind, x: p.XM, y: p.YM, w: p.WidthM, h: p.HeightM, row: p.WallRow };
    // Aussparungen (ausgeklinkte Steine neben Stürzen): absolute Lage x, y, Breite, Höhe in m
    if (p.CutoutXMs.Count > 0) {
      piece.cut = [];
      for (let i = 0; i < p.CutoutXMs.Count; i++) piece.cut.push(p.CutoutXMs.a[i], p.CutoutYMs.a[i], p.CutoutWidthsM.a[i], p.CutoutHeightsM.a[i]);
    }
    return piece;
  });
  const layouts = {};
  for (const g of geometry) {
    const row = g.RowIndex;
    const v = { mn: '', hj: 0, vj: 0, tf: 0, sl: 0, sh: 0, sw: 0, hl: 0 };
    const ok = plan.TryWallLayout(row, XRt.RefF(v, 'mn'), XRt.RefF(v, 'hj'), XRt.RefF(v, 'vj'), XRt.RefF(v, 'tf'), XRt.RefF(v, 'sl'), XRt.RefF(v, 'sh'), XRt.RefF(v, 'sw'), XRt.RefF(v, 'hl'));
    if (ok) layouts[row] = v;
  }
  return { pieces, layouts };
}

/** Wie calculate(), dazu der Plan als einfache Daten (planData). */
export function calculateWithPlan(data, options = {}) {
  const request = buildRequest(data);
  const duration = options.deadlineUs ?? DEFAULT_DEADLINE_US;
  request.DeadlineDurationMicroseconds = duration;
  request.DeadlineMicroseconds = duration > 0 ? XSystem.Microseconds + duration : 0;
  const t0 = XSystem.Microseconds;
  const res = MasonryBackgroundCalculator.Calculate(request);
  return { result: resultToData(res), plan: planData(res, data.Geometry), cancelled: request.CancelRequested, cancelReason: request.CancelReason, ms: (XSystem.Microseconds - t0) / 1000 };
}
