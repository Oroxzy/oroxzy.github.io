// BeamSmith Web – Rechenkern des Durchlaufträgers.
//
// 1:1 aus der Desktop-App übernommen (BeamAnalysisResult, BeamMatrix, AnalysisLoadNode, AnalysisSupportNode,
// BeamSection und die Prüfungen aus BeamModel), damit Web und Desktop dieselben Zahlen liefern.
// Verfahren: Übertragungsverfahren mit dem Zustand (w, φ, M, V) je Abschnitt; die Lager werden rekursiv von links
// nach rechts eliminiert, danach läuft die Rechnung noch einmal über den Träger und legt je Abschnitt Polynome für
// Querkraft, Moment und Durchbiegung an.
//
// Einheiten wie in der Desktop-Datei (.bmxj): Längen m, E kN/m², I m⁴, A m², Kräfte kN, Streckenlasten kN/m.
// Vorzeichen: Last nach unten positiv, Auflagerkraft nach oben positiv, Feldmoment (Zug unten) positiv,
// Durchbiegung nach unten positiv. ShearAt(x) ist die Vertikalresultierende links von x (nach oben positiv).
// Einspannungen gibt es nur an den Trägerenden (wie in der Desktop-App).

import { t, tr } from '../shared/i18n.js';

export const EPSILON = 0.000001;
export const MAXIMUM_SUPPORT_COUNT = 128;
export const MAXIMUM_LOAD_COUNT = 512;
export const MINIMUM_BEAM_LENGTH = EPSILON * 4.0;

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// ---------------------------------------------------------------- BeamMatrix

class BeamMatrix {
  constructor(rows, columns, diagonal = 0.0) {
    this.rows = Math.max(0, rows);
    this.columns = Math.max(0, columns);
    this.data = new Array(this.rows * this.columns).fill(0.0);
    if (Math.abs(diagonal) > 0.000000000001) {
      const count = Math.min(this.rows, this.columns);
      for (let i = 0; i < count; i++) this.set(i, i, diagonal);
    }
  }

  value(row, column) {
    if (row < 0 || row >= this.rows || column < 0 || column >= this.columns) return 0.0;
    return this.data[row * this.columns + column];
  }

  set(row, column, value) {
    if (row < 0 || row >= this.rows || column < 0 || column >= this.columns) return;
    this.data[row * this.columns + column] = value;
  }

  clone() {
    const copy = new BeamMatrix(this.rows, this.columns);
    copy.data = this.data.slice();
    return copy;
  }

  addInPlace(other) {
    if (!other || other.rows !== this.rows || other.columns !== this.columns) return;
    for (let i = 0; i < this.data.length; i++) this.data[i] += other.data[i];
  }

  subtractInPlace(other) {
    if (!other || other.rows !== this.rows || other.columns !== this.columns) return;
    for (let i = 0; i < this.data.length; i++) this.data[i] -= other.data[i];
  }

  multiplyScalar(scalar) {
    for (let i = 0; i < this.data.length; i++) this.data[i] *= scalar;
  }

  multipliedBy(right) {
    if (!right || this.columns !== right.rows) return new BeamMatrix(0, 0);
    const result = new BeamMatrix(this.rows, right.columns);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < right.columns; c++) {
        let sum = 0.0;
        for (let k = 0; k < this.columns; k++) sum += this.value(r, k) * right.value(k, c);
        result.set(r, c, sum);
      }
    }
    return result;
  }

  isFinite() {
    return this.data.every(isFiniteNumber);
  }

  determinant2x2() {
    if (this.rows !== 2 || this.columns !== 2) return 0.0;
    return this.value(0, 0) * this.value(1, 1) - this.value(1, 0) * this.value(0, 1);
  }

  isSingular2x2() {
    if (this.rows !== 2 || this.columns !== 2) return true;
    if (!this.isFinite()) return true;
    const product1 = this.value(0, 0) * this.value(1, 1);
    const product2 = this.value(1, 0) * this.value(0, 1);
    if (!isFiniteNumber(product1) || !isFiniteNumber(product2)) return true;
    const scale = Math.max(Math.abs(product1), Math.abs(product2));
    if (scale === 0.0) return true;
    return Math.abs(product1 - product2) <= scale * 0.000000000001;
  }

  inverse2x2() {
    const result = new BeamMatrix(2, 2);
    if (this.rows !== 2 || this.columns !== 2 || this.isSingular2x2()) return result;
    const d = this.determinant2x2();
    result.set(0, 0, this.value(1, 1) / d);
    result.set(0, 1, -this.value(0, 1) / d);
    result.set(1, 0, -this.value(1, 0) / d);
    result.set(1, 1, this.value(0, 0) / d);
    return result;
  }

  solve2x2(rhs) {
    const solved = new BeamMatrix(2, 1);
    if (!rhs || this.rows !== 2 || this.columns !== 2) return solved;
    if (!rhs.isFinite() || this.isSingular2x2()) return solved;
    const d = this.determinant2x2();
    const d1 = rhs.value(0, 0) * this.value(1, 1) - rhs.value(1, 0) * this.value(0, 1);
    const d2 = this.value(0, 0) * rhs.value(1, 0) - this.value(1, 0) * rhs.value(0, 0);
    solved.set(0, 0, d1 / d);
    solved.set(1, 0, d2 / d);
    return solved;
  }
}

// ---------------------------------------------------------------- BeamSection (Polynom je Abschnitt)

class BeamSection {
  constructor() {
    this.startPosition = 0.0;
    this.length = 0.0;
    this.a0 = 0.0;
    this.a1 = 0.0;
    this.a2 = 0.0;
    this.a3 = 0.0;
    this.a4 = 0.0;
    this.a5 = 0.0;
  }

  valueAtLocal(x) {
    return ((((this.a5 * x + this.a4) * x + this.a3) * x + this.a2) * x + this.a1) * x + this.a0;
  }
}

// ---------------------------------------------------------------- Knoten der Rechnung

const LOAD_POINT = 0;
const LOAD_DISTRIBUTED = 1;

class AnalysisLoadNode {
  constructor(kind, position, value, valueEnd, length) {
    this.kind = kind;
    this.position = position;
    this.value = value;
    this.valueEnd = valueEnd;
    this.length = length;
    this.effectivePosition = position;
    this.isApplied = false;
    this.isSupportLoad = false;
  }

  getDistance(startPosition) {
    if (this.kind === LOAD_POINT) {
      if (!this.isSupportLoad) {
        if (Math.abs(startPosition - this.position) < EPSILON) return 0.0;
        if (startPosition - this.position < EPSILON) return this.position - startPosition;
      }
      return -1.0;
    }
    if (Math.abs(startPosition - this.position) < EPSILON) return this.length;
    const endPosition = this.position + this.length;
    if (Math.abs(startPosition - endPosition) < EPSILON || startPosition > endPosition) return -1.0;
    if (startPosition < this.position) return this.position - startPosition;
    return endPosition - startPosition;
  }

  getLoadVector(startPosition, segmentLength) {
    const vector = new BeamMatrix(4, 1);
    if (this.kind === LOAD_POINT) {
      if (!this.isSupportLoad) vector.set(3, 0, -this.value);
      return vector;
    }
    if (segmentLength < EPSILON) return vector;
    const offset = Math.max(0.0, startPosition - this.position);
    const baseLength = Math.max(this.length, EPSILON);
    const q0 = this.value + ((this.valueEnd - this.value) * offset) / baseLength;
    const q1 = this.value + ((this.valueEnd - this.value) * (offset + segmentLength)) / baseLength;
    const slope = (q1 - q0) / segmentLength;
    const l = segmentLength;
    vector.set(3, 0, -(q0 * l + (slope * l * l) / 2.0));
    vector.set(2, 0, -((q0 * l * l) / 2.0 + (slope * l * l * l) / 6.0));
    vector.set(1, 0, (q0 * l * l * l) / 6.0 + (slope * l * l * l * l) / 24.0);
    vector.set(0, 0, (q0 * l * l * l * l) / 24.0 + (slope * l * l * l * l * l) / 120.0);
    return vector;
  }

  isLoadVector(startPosition, segmentLength) {
    if (this.kind === LOAD_POINT) {
      return !this.isSupportLoad && !this.isApplied && segmentLength < EPSILON && Math.abs(startPosition - this.position) < EPSILON;
    }
    return segmentLength > EPSILON && startPosition >= this.position - EPSILON && startPosition <= this.position + this.length - EPSILON;
  }

  markApplied(appliedPosition) {
    this.isApplied = true;
    this.effectivePosition = appliedPosition;
  }

  markSupportLoad(supportPosition) {
    this.isSupportLoad = true;
    this.effectivePosition = supportPosition;
  }
}

const SUPPORT_FIXED = 'fixed';
const SUPPORT_HINGE = 'hinge';
const SUPPORT_ROLLER = 'roller';
const SUPPORT_FREE = 'free';

class AnalysisSupportNode {
  constructor(position, kind) {
    this.position = position;
    this.kind = kind;
    this.state = new BeamMatrix(4, 2);
    this.force = new BeamMatrix(4, 1);
    if (kind === SUPPORT_FIXED) {
      this.state.set(2, 0, 1.0);
      this.state.set(3, 1, 1.0);
    } else if (kind === SUPPORT_HINGE || kind === SUPPORT_ROLLER) {
      this.state.set(1, 0, 1.0);
      this.state.set(3, 1, 1.0);
    } else {
      this.state.set(0, 0, 1.0);
      this.state.set(1, 1, 1.0);
    }
  }

  isPhysicalSupport() {
    return this.kind !== SUPPORT_FREE;
  }

  knownRows() {
    const rows = [];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(this.state.value(i, 0)) < EPSILON && Math.abs(this.state.value(i, 1)) < EPSILON) rows.push(i);
    }
    while (rows.length < 2) rows.push(0);
    return rows;
  }

  unknownRows() {
    const rows = [];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(this.state.value(i, 0)) > EPSILON || Math.abs(this.state.value(i, 1)) > EPSILON) rows.push(i);
    }
    while (rows.length < 2) rows.push(0);
    return rows;
  }

  setForce(matrix) {
    if (!matrix) return;
    for (let i = 0; i < 4; i++) this.force.set(i, 0, matrix.value(i, 0));
  }
}

function factorial(value) {
  return value <= 1 ? 1.0 : value * factorial(value - 1);
}

// ---------------------------------------------------------------- Prüfungen aus BeamModel

export function normalizePositionOnBeam(model, position) {
  const length = model.length;
  if (!isFiniteNumber(position) || !isFiniteNumber(length) || length < MINIMUM_BEAM_LENGTH) return null;
  if (position < -EPSILON || position > length + EPSILON) return null;
  if (Math.abs(position) <= EPSILON) return 0.0;
  if (Math.abs(position - length) <= EPSILON) return length;
  return Math.max(0.0, Math.min(length, position));
}

export function normalizeRangeOnBeam(model, position, rangeLength) {
  const length = model.length;
  if (!isFiniteNumber(position) || !isFiniteNumber(rangeLength) || !isFiniteNumber(length)) return null;
  if (length < MINIMUM_BEAM_LENGTH || rangeLength <= EPSILON) return null;
  if (rangeLength > length + EPSILON) return null;
  if (Math.abs(rangeLength - length) <= EPSILON) rangeLength = length;
  const maximumStart = Math.max(0.0, length - rangeLength);
  if (position < -EPSILON || position > maximumStart + EPSILON) return null;
  if (Math.abs(position) <= EPSILON) position = 0.0;
  else if (Math.abs(position - maximumStart) <= EPSILON) position = maximumStart;
  else position = Math.max(0.0, Math.min(maximumStart, position));
  return { position, length: rangeLength };
}

export function fixedDegreeCount(model) {
  let count = 0;
  for (const support of model.supports) {
    if (support.kind === SUPPORT_FIXED) count += 2;
    else if (support.kind === SUPPORT_HINGE || support.kind === SUPPORT_ROLLER) count += 1;
  }
  return count;
}

export function modelEI(model) {
  return model.E * model.I;
}

// Gründe, warum nicht gerechnet werden kann (leer = alles in Ordnung). Entspricht HasValidFiniteData und
// CanRunAnalysis der Desktop-App, mit Texten für die Oberfläche (gleich in der gewählten Sprache).
export function modelProblems(model) {
  const problems = [];
  if (!model) return [t('Kein Modell.')];
  if (!isFiniteNumber(model.length) || model.length < MINIMUM_BEAM_LENGTH) problems.push(t('Die Trägerlänge fehlt, ist ungültig oder zu klein.'));
  if (!isFiniteNumber(model.E) || model.E <= 0.0) problems.push(t('Der Elastizitätsmodul E muss grösser als 0 sein.'));
  if (!isFiniteNumber(model.I) || model.I <= 0.0) problems.push(t('Das Trägheitsmoment I muss grösser als 0 sein.'));
  if (!isFiniteNumber(model.A) || model.A <= 0.0) problems.push(t('Die Querschnittsfläche A muss grösser als 0 sein.'));
  if (problems.length) return problems;
  if (model.supports.length > MAXIMUM_SUPPORT_COUNT) problems.push(tr`Höchstens ${MAXIMUM_SUPPORT_COUNT} Lager.`);
  if (model.loads.length > MAXIMUM_LOAD_COUNT) problems.push(tr`Höchstens ${MAXIMUM_LOAD_COUNT} Lasten.`);
  const ei = modelEI(model);
  if (!isFiniteNumber(ei) || ei <= 0.0) problems.push(t('E · I ist ungültig.'));
  const seen = [];
  model.supports.forEach((support, index) => {
    const name = support.name || tr`Lager ${index + 1}`;
    const position = normalizePositionOnBeam(model, support.position);
    if (position === null) {
      problems.push(tr`${name} liegt nicht auf dem Träger.`);
      return;
    }
    if (support.kind === SUPPORT_FIXED) {
      if (position !== 0.0 && position !== model.length) problems.push(tr`${name}: Eine Einspannung ist nur am Trägeranfang oder am Trägerende möglich.`);
    } else if (support.kind !== SUPPORT_HINGE && support.kind !== SUPPORT_ROLLER) {
      problems.push(tr`${name}: unbekannte Lagerart.`);
    }
    if (seen.some((other) => Math.abs(other - position) < EPSILON)) problems.push(tr`${name} liegt an derselben Stelle wie ein anderes Lager – eines verschieben oder löschen.`);
    seen.push(position);
  });
  model.loads.forEach((load, index) => {
    const name = load.name || tr`Last ${index + 1}`;
    if (!isFiniteNumber(load.value) || !isFiniteNumber(load.valueEnd)) {
      problems.push(tr`${name}: Wert fehlt.`);
      return;
    }
    if (load.kind === 'distributed') {
      if (normalizeRangeOnBeam(model, load.position, load.length) === null) problems.push(tr`${name} liegt nicht ganz auf dem Träger oder hat keine Länge.`);
    } else if (normalizePositionOnBeam(model, load.position) === null) {
      problems.push(tr`${name} liegt nicht auf dem Träger.`);
    }
  });
  if (!problems.length && fixedDegreeCount(model) < 2) {
    problems.push(model.supports.length ? t('Das System ist verschieblich: Es braucht mindestens zwei Lager oder eine Einspannung.') : t('Es gibt noch kein Lager.'));
  }
  return problems;
}

export function canRunAnalysis(model) {
  return modelProblems(model).length === 0;
}

export function totalVerticalLoad(model) {
  let total = 0.0;
  for (const load of model.loads) {
    total += load.kind === 'distributed' ? ((load.value + load.valueEnd) * load.length) / 2.0 : load.value;
  }
  return total;
}

// ---------------------------------------------------------------- BeamAnalysisResult

export class BeamAnalysisResult {
  constructor(model) {
    this.model = model;
    this.supportReactions = new Map();
    this.supportMoments = new Map();
    this.isValid = false;
    this.analyse();
  }

  get ei() {
    return modelEI(this.model);
  }

  absoluteLoadForceReference() {
    let total = 0.0;
    for (const load of this.model.loads) {
      if (load.kind !== 'distributed') {
        total += Math.abs(load.value);
        continue;
      }
      const a = Math.abs(load.value);
      const b = Math.abs(load.valueEnd);
      if (a === 0.0 && b === 0.0) continue;
      if ((load.value >= 0.0 && load.valueEnd >= 0.0) || (load.value <= 0.0 && load.valueEnd <= 0.0)) {
        total += (load.length * (a + b)) / 2.0;
      } else {
        const scale = Math.max(a, b);
        const scaledA = a / scale;
        const scaledB = b / scale;
        total += (load.length * scale * (scaledA * scaledA + scaledB * scaledB)) / (2.0 * (scaledA + scaledB));
      }
    }
    return total;
  }

  addResultSections(position, distance, state1, state2) {
    const ei = this.ei;
    const q = new BeamSection();
    q.startPosition = position;
    q.length = distance;
    const qStart = state1.value(3, 0);
    const qEnd = state2.value(3, 0);
    const shape = this.getDistributedShape(position, distance);
    if (shape.found) {
      q.a0 = qStart;
      q.a1 = -shape.q0;
      q.a2 = -shape.slope / 2.0;
    } else {
      q.a0 = qStart;
      q.a1 = (qEnd - qStart) / distance;
    }
    this.shearSections.push(q);

    const moment = new BeamSection();
    moment.startPosition = position;
    moment.length = distance;
    moment.a0 = state1.value(2, 0);
    moment.a1 = q.a0;
    moment.a2 = q.a1 / 2.0;
    moment.a3 = q.a2 / 3.0;
    this.momentSections.push(moment);

    const displacement = new BeamSection();
    const q1 = -state1.value(3, 0);
    const m1 = -state1.value(2, 0);
    const phi1 = state1.value(1, 0) * ei;
    const w1 = state1.value(0, 0) * ei;
    displacement.startPosition = position;
    displacement.length = distance;
    displacement.a5 = shape.slope / (120.0 * ei);
    displacement.a4 = shape.q0 / (24.0 * ei);
    displacement.a3 = q1 / (6.0 * ei);
    displacement.a2 = m1 / (2.0 * ei);
    displacement.a1 = phi1 / ei;
    displacement.a0 = w1 / ei;
    this.deflectionSections.push(displacement);
  }

  analyse() {
    this.isValid = false;
    if (!this.model || !canRunAnalysis(this.model)) return;
    this.buildAnalysisModel();
    this.ensureEndNodes();
    this.isValid = true;
    this.computeSupportForces();
    if (!this.isValid) return;
    if (!this.hasFiniteAnalysisState()) {
      this.isValid = false;
      return;
    }

    this.shearSections = [];
    this.momentSections = [];
    this.deflectionSections = [];
    this.resetAppliedLoads();

    let state1 = new BeamMatrix(4, 1);
    let state2 = new BeamMatrix(4, 1);
    let position = 0.0;
    let isPointLoad = true;

    for (let supportIndex = 0; supportIndex < this.supports.length; supportIndex++) {
      const endPosition = this.supports[supportIndex].position;
      let guard = 0;
      while (position < endPosition - EPSILON && guard < 10000) {
        guard++;
        const distance = this.getDistance(position, endPosition, isPointLoad);
        isPointLoad = !(distance < EPSILON);
        if (distance > EPSILON) state2 = this.getTransferMatrix(distance).multipliedBy(state2);
        const loadVector = new BeamMatrix(4, 1);
        this.getLoadVector(loadVector, position, distance);
        state2.addInPlace(loadVector);
        if (distance > EPSILON) {
          this.addResultSections(position, distance, state1, state2);
          position += distance;
        }
        state1 = state2.clone();
      }

      if (position < endPosition - EPSILON) {
        this.isValid = false;
        return;
      }

      if (position < EPSILON) {
        state2 = this.startState.clone();
      } else if (Math.abs(position - this.model.length) < EPSILON) {
        state2.addInPlace(this.endState);
        cleanSmallValues(state2);
      } else {
        state2.addInPlace(this.supports[supportIndex].force);
      }
      if (!state2.isFinite()) {
        this.isValid = false;
        return;
      }
      state1 = state2.clone();
    }

    this.buildSupportReactions();
    if (!this.equilibriumChecksPass()) {
      this.isValid = false;
      return;
    }
    this.computeExtrema();
    if (!this.hasFiniteResultData()) this.isValid = false;
  }

  buildAnalysisModel() {
    this.supports = [];
    this.loads = [];
    for (const support of this.model.supports) {
      if (support.kind === SUPPORT_FIXED || support.kind === SUPPORT_HINGE || support.kind === SUPPORT_ROLLER) {
        this.insertSupportSorted(new AnalysisSupportNode(support.position, support.kind));
      }
    }
    const stations = this.analysisStationPositions();
    for (const load of this.model.loads) {
      if (load.kind !== 'distributed') {
        this.insertLoadSorted(new AnalysisLoadNode(LOAD_POINT, load.position, load.value, load.value, 0.0));
      } else {
        // Eine Streckenlastkante innerhalb der Toleranz eines Lagers, einer anderen Kante oder einer Punktlast
        // wird auf die Station gelegt, an der die Rechnung anhält (nur für die Rechnung, nicht im Modell).
        let loadStart = load.position;
        let loadLength = load.length;
        const snappedStart = this.canonicalLoadEdgePosition(load.position, stations);
        const snappedEnd = this.canonicalLoadEdgePosition(load.position + load.length, stations);
        if ((snappedStart !== load.position || snappedEnd !== load.position + load.length) && snappedEnd - snappedStart > EPSILON) {
          loadStart = snappedStart;
          loadLength = snappedEnd - snappedStart;
        }
        this.insertLoadSorted(new AnalysisLoadNode(LOAD_DISTRIBUTED, loadStart, load.value, load.valueEnd, loadLength));
      }
    }
  }

  analysisStationPositions() {
    const candidates = [0.0, this.model.length];
    for (const support of this.supports) if (support.isPhysicalSupport()) candidates.push(support.position);
    for (const load of this.model.loads) {
      candidates.push(this.nearbySupportPosition(load.position));
      if (load.kind === 'distributed') candidates.push(this.nearbySupportPosition(load.position + load.length));
    }
    candidates.sort((a, b) => a - b);
    const stations = [];
    for (const candidate of candidates) {
      if (!stations.length || candidate - stations[stations.length - 1] >= EPSILON) stations.push(candidate);
    }
    return stations;
  }

  canonicalLoadEdgePosition(position, stations) {
    const result = this.nearbySupportPosition(position);
    let low = 0;
    let high = stations.length - 1;
    let matchIndex = -1;
    while (low <= high) {
      const middle = low + Math.floor((high - low) / 2);
      if (stations[middle] <= result) {
        matchIndex = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    if (matchIndex >= 0 && result - stations[matchIndex] < EPSILON) return stations[matchIndex];
    return result;
  }

  buildSupportReactions() {
    this.supportReactions = new Map();
    this.supportMoments = new Map();
    this.reactionLeft = 0.0;
    this.reactionRight = 0.0;
    this.maxReaction = 0.0;
    this.reactionSum = 0.0;
    this.loadSum = 0.0;
    this.equilibriumError = 0.0;
    this.reactionMomentSum = 0.0;
    this.loadMomentSum = 0.0;
    this.supportMomentSum = 0.0;
    this.momentEquilibriumError = 0.0;
    this.forceEquilibriumTolerance = 0.0;
    this.momentEquilibriumTolerance = 0.0;

    for (const support of this.supports) {
      if (!support.isPhysicalSupport()) continue;
      const supportMoment = support.force.value(2, 0);
      let reaction = support.force.value(3, 0);
      for (const load of this.loads) {
        if (load.kind === LOAD_POINT && load.isSupportLoad && Math.abs(load.effectivePosition - support.position) < EPSILON) reaction += load.value;
      }
      this.supportReactions.set(support.position, reaction);
      this.supportMoments.set(support.position, supportMoment);
      if (Math.abs(support.position) < EPSILON) this.reactionLeft = reaction;
      if (Math.abs(support.position - this.model.length) < EPSILON) this.reactionRight = reaction;
      this.maxReaction = Math.max(this.maxReaction, Math.abs(reaction));
      this.reactionSum += reaction;
      this.reactionMomentSum += reaction * support.position;
      if (support.kind === SUPPORT_FIXED) {
        // force.value(2) ist das innere Moment am Trägerende; das äussere Einspannmoment hat links die
        // entgegengesetzte und rechts dieselbe Drehrichtung.
        if (Math.abs(support.position) <= EPSILON) this.supportMomentSum -= supportMoment;
        else if (Math.abs(support.position - this.model.length) <= EPSILON) this.supportMomentSum += supportMoment;
      }
    }

    for (const load of this.loads) {
      if (load.kind === LOAD_DISTRIBUTED) {
        const loadForce = ((load.value + load.valueEnd) * load.length) / 2.0;
        this.loadSum += loadForce;
        this.loadMomentSum += load.effectivePosition * loadForce + load.length * load.length * (load.value / 6.0 + load.valueEnd / 3.0);
      } else {
        this.loadSum += load.value;
        this.loadMomentSum += load.value * load.effectivePosition;
      }
    }
    this.equilibriumError = this.reactionSum - this.loadSum;
    this.momentEquilibriumError = this.reactionMomentSum + this.supportMomentSum - this.loadMomentSum;

    const absoluteForceReference = this.absoluteLoadForceReference();
    const forceScale = Math.max(absoluteForceReference, Math.max(Math.abs(this.reactionSum), Math.abs(this.loadSum)));
    this.forceEquilibriumTolerance = Math.max(EPSILON, forceScale * 0.00000001);
    let momentScale = Math.max(Math.abs(this.reactionMomentSum), Math.max(Math.abs(this.loadMomentSum), Math.abs(this.supportMomentSum)));
    momentScale = Math.max(momentScale, absoluteForceReference * this.model.length);
    this.momentEquilibriumTolerance = Math.max(EPSILON * Math.max(1.0, this.model.length), momentScale * 0.00000001);
  }

  equilibriumChecksPass() {
    const values = [this.equilibriumError, this.momentEquilibriumError, this.forceEquilibriumTolerance, this.momentEquilibriumTolerance];
    if (!values.every(isFiniteNumber)) return false;
    if (this.forceEquilibriumTolerance < 0.0 || this.momentEquilibriumTolerance < 0.0) return false;
    return Math.abs(this.equilibriumError) <= this.forceEquilibriumTolerance && Math.abs(this.momentEquilibriumError) <= this.momentEquilibriumTolerance;
  }

  hasFiniteAnalysisState() {
    if (!this.startState || !this.endState) return false;
    if (!this.startState.isFinite() || !this.endState.isFinite()) return false;
    return this.supports.every((support) => support.state.isFinite() && support.force.isFinite());
  }

  hasFiniteResultData() {
    const values = [this.reactionLeft, this.reactionRight, this.maxReaction, this.reactionSum, this.loadSum, this.equilibriumError, this.reactionMomentSum,
      this.loadMomentSum, this.supportMomentSum, this.momentEquilibriumError, this.forceEquilibriumTolerance, this.momentEquilibriumTolerance,
      this.maxShear, this.maxMoment, this.maxDeflection, this.signedMaxShear, this.signedMaxMoment, this.signedMaxDeflection];
    if (!values.every(isFiniteNumber)) return false;
    const finiteSection = (s) => [s.startPosition, s.length, s.a0, s.a1, s.a2, s.a3, s.a4, s.a5].every(isFiniteNumber);
    return this.shearSections.every(finiteSection) && this.momentSections.every(finiteSection) && this.deflectionSections.every(finiteSection);
  }

  // ---- Extremwerte

  computeExtrema() {
    this.signedMaxShear = 0.0;
    this.signedMaxMoment = 0.0;
    this.signedMaxDeflection = 0.0;
    for (const section of this.shearSections) this.updateShearExtremaFromSection(section);
    this.momentSections.forEach((moment, i) => this.updateMomentExtremaFromSections(moment, this.shearSections[i]));
    for (const section of this.deflectionSections) this.updateDeflectionExtremaFromSection(section);
    this.maxShear = Math.abs(this.signedMaxShear);
    this.maxMoment = Math.abs(this.signedMaxMoment);
    this.maxDeflection = Math.abs(this.signedMaxDeflection);
  }

  updateShearExtremaFromSection(section) {
    const update = (value) => {
      if (Math.abs(value) > Math.abs(this.signedMaxShear)) this.signedMaxShear = value;
    };
    update(section.valueAtLocal(0.0));
    update(section.valueAtLocal(section.length));
    if (Math.abs(section.a2) > EPSILON) {
      const stationaryRoot = -section.a1 / (2.0 * section.a2);
      if (isLocalSectionPosition(section, stationaryRoot)) update(section.valueAtLocal(clampLocal(stationaryRoot, section.length)));
    } else if (Math.abs(section.a1) > EPSILON) {
      const zeroRoot = -section.a0 / section.a1;
      if (isLocalSectionPosition(section, zeroRoot)) update(section.valueAtLocal(clampLocal(zeroRoot, section.length)));
    }
  }

  updateMomentExtremaFromSections(moment, shear) {
    const update = (value) => {
      if (Math.abs(value) > Math.abs(this.signedMaxMoment)) this.signedMaxMoment = value;
    };
    update(moment.valueAtLocal(0.0));
    update(moment.valueAtLocal(moment.length));
    for (const root of shearRoots(shear)) {
      if (isLocalSectionPosition(moment, root)) update(moment.valueAtLocal(clampLocal(root, moment.length)));
    }
  }

  updateDeflectionExtremaFromSection(section) {
    const update = (value) => {
      if (Math.abs(value) > Math.abs(this.signedMaxDeflection)) this.signedMaxDeflection = value;
    };
    update(section.valueAtLocal(0.0));
    update(section.valueAtLocal(section.length));
    for (const root of deflectionSlopeRoots(section)) update(section.valueAtLocal(root));
  }

  maxShearPosition() {
    const best = { value: 0.0, position: -1.0 };
    for (const shear of this.shearSections) {
      positionCandidate(best, shear, 0.0);
      positionCandidate(best, shear, shear.length);
      if (Math.abs(shear.a2) > EPSILON) {
        const stationaryRoot = -shear.a1 / (2.0 * shear.a2);
        if (isLocalSectionPosition(shear, stationaryRoot)) positionCandidate(best, shear, stationaryRoot);
      } else if (Math.abs(shear.a1) > EPSILON) {
        const zeroRoot = -shear.a0 / shear.a1;
        if (isLocalSectionPosition(shear, zeroRoot)) positionCandidate(best, shear, zeroRoot);
      }
    }
    return best.position;
  }

  maxMomentPosition() {
    const best = { value: 0.0, position: -1.0 };
    this.momentSections.forEach((moment, i) => {
      positionCandidate(best, moment, 0.0);
      positionCandidate(best, moment, moment.length);
      for (const root of shearRoots(this.shearSections[i])) {
        if (isLocalSectionPosition(moment, root)) positionCandidate(best, moment, clampLocal(root, moment.length));
      }
    });
    return best.position;
  }

  maxDeflectionPosition() {
    const best = { value: 0.0, position: -1.0 };
    for (const deflection of this.deflectionSections) {
      positionCandidate(best, deflection, 0.0);
      positionCandidate(best, deflection, deflection.length);
      for (const root of deflectionSlopeRoots(deflection)) positionCandidate(best, deflection, root);
    }
    return best.position;
  }

  // Stellen mit V = 0 im Abschnitt (Extremwerte von M) und mit w' = 0 (Extremwerte von w).
  momentTurningPointPositions() {
    const positions = [];
    for (const shear of this.shearSections) {
      for (const root of shearRoots(shear)) {
        if (root <= EPSILON || root >= shear.length - EPSILON) continue;
        this.addCriticalPosition(positions, shear.startPosition + clampLocal(root, shear.length));
      }
    }
    return positions;
  }

  deflectionTurningPointPositions() {
    const positions = [];
    for (const section of this.deflectionSections) {
      if (section.length <= EPSILON) continue;
      for (const root of deflectionSlopeRoots(section)) {
        const tolerance = Math.max(this.model.length * 0.0000000001, 0.0000000001);
        this.addCriticalPosition(positions, section.startPosition + root, tolerance);
      }
    }
    return positions;
  }

  addCriticalPosition(positions, position, duplicateTolerance = -1.0) {
    if (position < -EPSILON || position > this.model.length + EPSILON) return;
    position = Math.max(0.0, Math.min(this.model.length, position));
    if (duplicateTolerance < 0.0) duplicateTolerance = Math.max(this.model.length / 100000.0, EPSILON);
    if (positions.some((existing) => Math.abs(existing - position) <= duplicateTolerance)) return;
    positions.push(position);
  }

  // ---- Werte

  shearAt(x) {
    return valueFromSections(this.shearSections, x);
  }

  momentAt(x) {
    return valueFromSections(this.momentSections, x);
  }

  deflectionAt(x) {
    return valueFromSections(this.deflectionSections, x);
  }

  // ---- Lager und Lasten

  computeSupportForces() {
    this.startState = new BeamMatrix(4, 1);
    this.endState = new BeamMatrix(4, 1);

    // Eine Punktlast innerhalb der Toleranz eines Lagers geht direkt in dessen Reaktion.
    for (const load of this.loads) {
      if (load.kind !== LOAD_POINT) continue;
      let nearestSupport = null;
      let nearestDistance = EPSILON;
      for (const support of this.supports) {
        if (!support.isPhysicalSupport()) continue;
        const distance = Math.abs(load.position - support.position);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestSupport = support;
        }
      }
      if (nearestSupport) load.markSupportLoad(nearestSupport.position);
    }
    this.resetAppliedLoads();

    if (!this.supports.length) return;
    const current = this.supports[0];
    const transfer = current.state.clone();
    const loadVector = new BeamMatrix(4, 1);
    const forces = { matrix: new BeamMatrix(2, 1) };
    if (this.supports.length >= 2) this.setCurrentSupportForces(forces, current, transfer, loadVector, 1);

    const unknownRows = current.unknownRows();
    const supportForce = new BeamMatrix(4, 1);
    for (let i = 0; i <= 1; i++) {
      if (unknownRows[i] > 1) supportForce.set(unknownRows[i], 0, forces.matrix.value(i, 0));
      this.startState.set(unknownRows[i], 0, forces.matrix.value(i, 0));
    }
    current.setForce(supportForce);
  }

  setCurrentSupportForces(forces, previous, transferIn, loadIn, currentIndex) {
    if (currentIndex < 0 || currentIndex > this.supports.length - 1 || this.supports.length > MAXIMUM_SUPPORT_COUNT + 2) {
      this.isValid = false;
      return;
    }
    const current = this.supports[currentIndex];
    let matrix = transferIn.clone();
    let loadVector = loadIn.clone();
    let startPosition = previous.position;
    const endPosition = current.position;
    let isPointLoad = true;
    let guard = 0;

    while (startPosition < endPosition - EPSILON && guard < 10000) {
      guard++;
      const distance = this.getDistance(startPosition, endPosition, isPointLoad);
      isPointLoad = !(distance < EPSILON);
      if (distance > EPSILON) {
        const stepMatrix = this.getTransferMatrix(distance);
        matrix = stepMatrix.multipliedBy(matrix);
        loadVector = stepMatrix.multipliedBy(loadVector);
      }
      this.getLoadVector(loadVector, startPosition, distance);
      if (distance > EPSILON) startPosition += distance;
    }

    if (startPosition < endPosition - EPSILON || !matrix.isFinite() || !loadVector.isFinite()) {
      this.isValid = false;
      return;
    }
    this.getLoadVector(loadVector, startPosition, 0.0);
    if (!loadVector.isFinite()) {
      this.isValid = false;
      return;
    }

    if (currentIndex < this.supports.length - 1) {
      const knownRows = [0, 1];
      const unknownRows = [2, 3];
      const z1 = new BeamMatrix(2, 2);
      const z2 = new BeamMatrix(2, 2);
      for (let i = 0; i <= 1; i++) {
        for (let j = 0; j <= 1; j++) {
          z1.set(i, j, matrix.value(knownRows[i], j));
          z2.set(i, j, matrix.value(unknownRows[i], j));
        }
      }
      const l1 = new BeamMatrix(2, 1);
      const l2 = new BeamMatrix(2, 1);
      for (let i = 0; i <= 1; i++) {
        l1.set(i, 0, loadVector.value(knownRows[i], 0));
        l2.set(i, 0, loadVector.value(unknownRows[i], 0));
      }
      if (z1.isSingular2x2()) {
        this.isValid = false;
        return;
      }
      const z1Inverse = z1.inverse2x2();
      const kk = z2.multipliedBy(z1Inverse);
      const lk = kk.multipliedBy(l1);
      lk.multiplyScalar(-1.0);
      lk.addInPlace(l2);

      const nextTransfer = new BeamMatrix(4, 4, 1.0);
      const nextLoad = new BeamMatrix(4, 1);
      for (let i = 0; i <= 1; i++) {
        for (let j = 0; j <= 1; j++) nextTransfer.set(i + 2, j, kk.value(i, j));
        nextLoad.set(i + 2, 0, lk.value(i, 0));
      }

      const nextA = nextTransfer.multipliedBy(current.state);
      this.setCurrentSupportForces(forces, current, nextA, nextLoad, currentIndex + 1);
      if (!this.isValid) return;

      const support = nextA.multipliedBy(forces.matrix);
      support.addInPlace(nextLoad);
      const supportForces = new BeamMatrix(4, 1);
      supportForces.set(3, 0, forces.matrix.value(1, 0));
      current.setForce(supportForces);

      const temp = new BeamMatrix(2, 1);
      for (let i = 0; i <= 1; i++) temp.set(i, 0, support.value(i, 0));
      temp.subtractInPlace(l1);
      forces.matrix = z1Inverse.multipliedBy(temp);
    } else {
      const knownRows = current.knownRows();
      const a = new BeamMatrix(2, 2);
      const result = new BeamMatrix(2, 1);
      for (let i = 0; i <= 1; i++) {
        for (let j = 0; j <= 1; j++) a.set(i, j, matrix.value(knownRows[i], j));
        result.set(i, 0, loadVector.value(knownRows[i], 0));
      }
      if (a.isSingular2x2()) {
        this.isValid = false;
        return;
      }
      result.multiplyScalar(-1.0);
      forces.matrix = a.solve2x2(result);

      const support = matrix.multipliedBy(forces.matrix);
      support.addInPlace(loadVector);
      this.endState = support.clone();
      this.endState.multiplyScalar(-1.0);
      support.set(0, 0, 0.0);
      support.set(1, 0, 0.0);
      support.set(3, 0, support.value(3, 0) * -1.0);
      current.setForce(support);
    }
  }

  ensureEndNodes() {
    let hasLeft = false;
    let hasRight = false;
    for (const support of this.supports) {
      if (Math.abs(support.position) < EPSILON) hasLeft = true;
      if (Math.abs(support.position - this.model.length) < EPSILON) hasRight = true;
    }
    if (!hasLeft) this.insertSupportSorted(new AnalysisSupportNode(0.0, SUPPORT_FREE));
    if (!hasRight) this.insertSupportSorted(new AnalysisSupportNode(this.model.length, SUPPORT_FREE));
  }

  getDistance(startPosition, endPosition, pointLoad) {
    let distance = endPosition - startPosition;
    for (const load of this.loads) {
      const currentDistance = load.getDistance(startPosition);
      if (Math.abs(currentDistance + 1.0) >= EPSILON && currentDistance < distance) {
        if (currentDistance < EPSILON) {
          if (pointLoad) distance = 0.0;
        } else {
          distance = currentDistance;
        }
      }
    }
    return distance < EPSILON ? 0.0 : distance;
  }

  getDistributedShape(startPosition) {
    let q0 = 0.0;
    let slope = 0.0;
    let found = false;
    for (const load of this.loads) {
      if (load.kind !== LOAD_DISTRIBUTED) continue;
      const loadEnd = load.position + load.length;
      if (startPosition >= load.position - EPSILON && startPosition < loadEnd - EPSILON) {
        const baseLength = Math.max(load.length, EPSILON);
        const offset = Math.max(0.0, startPosition - load.position);
        q0 += load.value + ((load.valueEnd - load.value) * offset) / baseLength;
        slope += (load.valueEnd - load.value) / baseLength;
        found = true;
      }
    }
    return { found, q0, slope };
  }

  getLoadVector(vector, startPosition, distance) {
    const ei = this.ei;
    for (const load of this.loads) {
      if (!load.isLoadVector(startPosition, distance)) continue;
      const contribution = load.getLoadVector(startPosition, distance);
      contribution.set(0, 0, contribution.value(0, 0) / ei);
      contribution.set(1, 0, contribution.value(1, 0) / ei);
      vector.addInPlace(contribution);
      if (load.kind === LOAD_POINT) load.markApplied(startPosition);
    }
  }

  getTransferMatrix(distance) {
    const ei = this.ei;
    const matrix = new BeamMatrix(4, 4);
    for (let i = 0; i <= 3; i++) {
      let p = 1.0;
      for (let j = i; j <= 3; j++) {
        if (i === j) {
          matrix.set(i, j, 1.0);
        } else {
          let value = p / factorial(j - i);
          if (i < 2 && j > 1) value /= -ei;
          matrix.set(i, j, value);
        }
        p *= distance;
      }
    }
    return matrix;
  }

  insertLoadSorted(load) {
    this.loads.push(load);
    for (let i = this.loads.length - 1; i >= 1; i--) {
      if (this.loads[i].position < this.loads[i - 1].position) [this.loads[i - 1], this.loads[i]] = [this.loads[i], this.loads[i - 1]];
    }
  }

  insertSupportSorted(support) {
    this.supports.push(support);
    for (let i = this.supports.length - 1; i >= 1; i--) {
      if (this.supports[i].position < this.supports[i - 1].position) [this.supports[i - 1], this.supports[i]] = [this.supports[i], this.supports[i - 1]];
    }
  }

  nearbySupportPosition(position) {
    let result = position;
    let nearestDistance = EPSILON;
    for (const support of this.supports) {
      if (!support.isPhysicalSupport()) continue;
      const distance = Math.abs(position - support.position);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        result = support.position;
      }
    }
    return result;
  }

  resetAppliedLoads() {
    for (const load of this.loads) load.isApplied = false;
  }
}

// ---------------------------------------------------------------- Hilfsfunktionen

function cleanSmallValues(matrix) {
  for (let r = 0; r < matrix.rows; r++) {
    for (let c = 0; c < matrix.columns; c++) {
      if (Math.abs(matrix.value(r, c)) < EPSILON) matrix.set(r, c, 0.0);
    }
  }
}

function isLocalSectionPosition(section, x) {
  return x >= -EPSILON && x <= section.length + EPSILON;
}

function clampLocal(x, length) {
  if (x < 0.0) return 0.0;
  if (x > length) return length;
  return x;
}

function positionCandidate(best, section, localX) {
  const x = clampLocal(localX, section.length);
  const value = section.valueAtLocal(x);
  if (Math.abs(value) > Math.abs(best.value)) {
    best.value = value;
    best.position = section.startPosition + x;
  }
}

// Nullstellen der Querkraft im Abschnitt (lokal), wie in UpdateMomentExtremaFromSections.
function shearRoots(shear) {
  if (!shear) return [];
  if (Math.abs(shear.a2) > EPSILON) {
    let discriminant = shear.a1 * shear.a1 - 4.0 * shear.a2 * shear.a0;
    if (discriminant < -EPSILON) return [];
    if (discriminant < 0.0) discriminant = 0.0;
    const root = Math.sqrt(discriminant);
    return [(-shear.a1 - root) / (2.0 * shear.a2), (-shear.a1 + root) / (2.0 * shear.a2)];
  }
  if (Math.abs(shear.a1) > EPSILON) return [-shear.a0 / shear.a1];
  return [];
}

function addUnitIntervalRoot(roots, value) {
  if (!isFiniteNumber(value)) return;
  const tolerance = 0.000000000001;
  if (value < -tolerance || value > 1.0 + tolerance) return;
  value = Math.max(0.0, Math.min(1.0, value));
  if (roots.some((existing) => Math.abs(existing - value) <= tolerance)) return;
  roots.push(value);
  roots.sort((a, b) => a - b);
}

function polynomialDegree(coefficients) {
  if (!coefficients.length) return 0;
  let scale = 0.0;
  for (const coefficient of coefficients) scale = Math.max(scale, Math.abs(coefficient));
  if (scale === 0.0) return 0;
  const tolerance = Math.max(0.000000000000000001, scale * 0.00000000000001);
  for (let degree = coefficients.length - 1; degree >= 1; degree--) {
    if (Math.abs(coefficients[degree]) > tolerance) return degree;
  }
  return 0;
}

function polynomialValue(coefficients, degree, x) {
  if (!coefficients.length || degree < 0) return 0.0;
  degree = Math.min(degree, coefficients.length - 1);
  let value = coefficients[degree];
  for (let i = degree - 1; i >= 0; i--) value = value * x + coefficients[i];
  return value;
}

function polynomialRootsInUnitInterval(coefficients) {
  const roots = [];
  const degree = polynomialDegree(coefficients);
  if (degree < 1) return roots;
  if (degree === 1) {
    if (coefficients[1] !== 0.0) addUnitIntervalRoot(roots, -coefficients[0] / coefficients[1]);
    return roots;
  }
  const derivative = [];
  for (let i = 1; i <= degree; i++) derivative.push(i * coefficients[i]);
  const criticalRoots = polynomialRootsInUnitInterval(derivative);
  const partition = [];
  addUnitIntervalRoot(partition, 0.0);
  for (const critical of criticalRoots) addUnitIntervalRoot(partition, critical);
  addUnitIntervalRoot(partition, 1.0);

  let valueScale = 0.0;
  for (let i = 0; i <= degree; i++) valueScale += Math.abs(coefficients[i]);
  const valueTolerance = Math.max(0.000000000000000001, valueScale * 0.00000000001);

  // Doppelte Nullstellen wechseln das Vorzeichen nicht; sie sind Extremstellen und kommen über die Ableitung.
  for (const point of partition) {
    if (Math.abs(polynomialValue(coefficients, degree, point)) <= valueTolerance) addUnitIntervalRoot(roots, point);
  }
  for (let i = 0; i < partition.length - 1; i++) {
    let leftX = partition[i];
    let rightX = partition[i + 1];
    let leftValue = polynomialValue(coefficients, degree, leftX);
    const rightValue = polynomialValue(coefficients, degree, rightX);
    const brackets = (leftValue < 0.0 && rightValue > 0.0) || (leftValue > 0.0 && rightValue < 0.0);
    if (!brackets) continue;
    for (let iteration = 0; iteration <= 79; iteration++) {
      if (rightX - leftX <= 0.0000000000001) break;
      const middleX = (leftX + rightX) / 2.0;
      const middleValue = polynomialValue(coefficients, degree, middleX);
      if (middleValue === 0.0) {
        leftX = middleX;
        rightX = middleX;
        break;
      }
      if ((leftValue < 0.0 && middleValue > 0.0) || (leftValue > 0.0 && middleValue < 0.0)) {
        rightX = middleX;
      } else {
        leftX = middleX;
        leftValue = middleValue;
      }
    }
    addUnitIntervalRoot(roots, (leftX + rightX) / 2.0);
  }
  return roots;
}

function deflectionSlopeRoots(section) {
  const roots = [];
  if (!section || section.length <= 0.0) return roots;
  // x auf t = x/L normiert, damit die Toleranzen dimensionslos sind; die Ableitung ist quartisch in t.
  const length = section.length;
  const coefficients = [
    section.a1,
    2.0 * section.a2 * length,
    3.0 * section.a3 * length * length,
    4.0 * section.a4 * length * length * length,
    5.0 * section.a5 * length * length * length * length,
  ];
  if (!coefficients.every(isFiniteNumber)) return roots;
  for (const unitRoot of polynomialRootsInUnitInterval(coefficients)) {
    if (unitRoot <= 0.000000000001 || unitRoot >= 1.0 - 0.000000000001) continue;
    roots.push(unitRoot * length);
  }
  return roots;
}

function valueFromSections(sections, x) {
  if (!sections || !sections.length || !isFiniteNumber(x)) return 0.0;
  // Erster passender Abschnitt: an Punktlasten und Lagern gilt der Wert links (wie in der Desktop-App).
  let low = 0;
  let high = sections.length - 1;
  let matchIndex = -1;
  while (low <= high) {
    const middle = low + Math.floor((high - low) / 2);
    const candidate = sections[middle];
    const start = candidate.startPosition;
    const end = start + candidate.length;
    if (x < start - EPSILON) high = middle - 1;
    else if (x > end + EPSILON) low = middle + 1;
    else {
      matchIndex = middle;
      high = middle - 1;
    }
  }
  if (matchIndex < 0) return 0.0;
  const section = sections[matchIndex];
  const localX = Math.max(0.0, Math.min(section.length, x - section.startPosition));
  return section.valueAtLocal(localX);
}

// Rechnet ein Modell; liefert null, wenn das System nicht berechnet werden kann (wie RunAnalysis).
export function runAnalysis(model) {
  if (!canRunAnalysis(model)) return null;
  const result = new BeamAnalysisResult(model);
  return result.isValid ? result : null;
}
