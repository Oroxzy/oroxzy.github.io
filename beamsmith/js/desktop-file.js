// Dateien der BeamSmith-Desktop-App (.bmxj, JSON „BeamSmithXojo“ Version 1) öffnen und speichern.
// Desktop-Einheiten: Längen m, E kN/m², I m⁴, A m², Lasten nach unten positiv (kN, kN/m).
// Lagerarten: 0 = Einspannung, 1 = Gelenklager, 2 = Rollenlager; Lastarten: 0 = Einzellast, 1 = Streckenlast.
// Die Web-Version rechnet in E N/mm², I cm⁴, A cm²; Lasten mit Richtungspfeil und Betrag.

import { t } from '../shared/i18n.js';

const KIND_TO_TYPE = { 0: 'einspannung', 1: 'fest', 2: 'rolle' };
const TYPE_TO_KIND = { einspannung: 0, fest: 1, rolle: 2 };

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
const round = (value, digits = 9) => Math.round(value * 10 ** digits) / 10 ** digits;

export function isDesktopFile(raw) {
  return !!raw && typeof raw === 'object' && (raw.format === 'BeamSmithXojo' || (isNum(raw.length) && Array.isArray(raw.supports) && raw.supports.some((s) => s && isNum(s.kind))));
}

// Desktop-JSON → Eingabemodell der Web-Version (danach noch sanitizeModel)
export function fromDesktopFile(json) {
  if (json.format && json.format !== 'BeamSmithXojo') throw new Error(t('Unbekanntes Dateiformat.'));
  if (json.version !== undefined && json.version !== 1) throw new Error(t('Diese Dateiversion wird nicht unterstützt.'));
  if (!isNum(json.length) || json.length <= 0) throw new Error(t('Die Datei enthält keine Trägerlänge.'));
  const supports = (Array.isArray(json.supports) ? json.supports : []).map((s) => ({ type: KIND_TO_TYPE[s && s.kind] || 'fest', x: s && s.position }));
  const loads = [];
  let selfWeight = null;
  for (const load of Array.isArray(json.loads) ? json.loads : []) {
    if (!load || !isNum(load.position) || !isNum(load.value)) continue;
    if (load.kind === 1) {
      const end = isNum(load.valueEnd) ? load.valueEnd : load.value;
      const fullLength = Math.abs(load.position) < 1e-6 && isNum(load.length) && Math.abs(load.length - json.length) < 1e-6;
      // Eigengewicht über die ganze Länge: als Haken „Eigengewicht“ in der Karte Träger
      if (load.isSelfWeight && fullLength && Math.abs(end - load.value) < 1e-12 && !selfWeight) {
        selfWeight = { g: load.value, label: typeof load.selfWeightLabel === 'string' ? load.selfWeightLabel : '' };
        continue;
      }
      loads.push({ kind: 'q', dir: 'down', value: load.value, ...(Math.abs(end - load.value) > 1e-12 ? { value2: end } : {}), x1: load.position, x2: load.position + (isNum(load.length) ? load.length : 0), name: load.isSelfWeight ? 'g' : '' });
    } else {
      loads.push({ kind: 'F', dir: 'down', value: load.value, x: load.position, name: '' });
    }
  }
  const E = isNum(json.modulusOfElasticity) ? json.modulusOfElasticity / 1000 : 210000;
  const I = isNum(json.momentOfInertia) ? json.momentOfInertia * 1e8 : 8360;
  const A = isNum(json.axialArea) ? json.axialArea * 1e4 : 53.8;
  const profile = json.profileProof && json.profileProof.hasProfile && json.profileProof.profile && typeof json.profileProof.profile.profileName === 'string'
    ? json.profileProof.profile.profileName
    : '';
  // Abschnitte, die nur die Desktop-App auswertet (Profilnachweis, Kopplung mit Fachmodellen): unverändert mitführen
  // und beim Speichern zurückschreiben; der Lastfaktor des Trägernachweises gilt auch in der Web-Version
  const integration = json.integration && typeof json.integration === 'object' && json.integration.schema === 1 ? json.integration : null;
  const factor = integration && isNum(integration.profileDemandFactor) && integration.profileDemandFactor > 0 && integration.profileDemandFactor <= 10
    ? integration.profileDemandFactor
    : null;
  return {
    title: '',
    axis: [{ x: 0, z: 0 }, { x: json.length, z: 0 }],
    supports,
    loads,
    beam: { E: round(E, 6), I: round(I, 6), A: round(A, 6), selfWeight: !!selfWeight, g: selfWeight ? selfWeight.g : null, profile },
    profileFactor: factor,
    desktop: {
      integration,
      profileProof: json.profileProof && typeof json.profileProof === 'object' ? json.profileProof : null,
      profileName: profile,
      selfWeightLabel: selfWeight ? selfWeight.label : '',
    },
  };
}

// Eingabemodell der Web-Version → Desktop-JSON (öffnet in BeamSmith wie eine gespeicherte Datei)
export function toDesktopFile(model) {
  const length = Math.max(...model.axis.map((p) => p.x)) - Math.min(...model.axis.map((p) => p.x));
  const sign = (dir) => (dir === 'up' ? -1 : 1);
  const loads = [];
  const desktop = model.desktop && typeof model.desktop === 'object' ? model.desktop : {};
  // Profil seit dem Öffnen unverändert: Angaben der Desktop-Datei (Bezeichnung des Eigengewichts, Profilnachweis) behalten
  const sameProfile = !!desktop.profileName && desktop.profileName === (model.beam && model.beam.profile);
  if (model.beam && model.beam.selfWeight && isNum(model.beam.g) && model.beam.g !== 0) {
    const label = sameProfile && desktop.selfWeightLabel ? desktop.selfWeightLabel : model.beam.profile || '';
    loads.push({ kind: 1, position: 0, value: model.beam.g, valueEnd: model.beam.g, length, isSelfWeight: true, selfWeightLabel: label });
  }
  for (const load of model.loads) {
    if (load.kind === 'q') {
      if (![load.value, load.x1, load.x2].every(isNum)) continue;
      const x1 = Math.min(load.x1, load.x2);
      const x2 = Math.max(load.x1, load.x2);
      let v1 = sign(load.dir) * load.value;
      let v2 = sign(load.dir) * (isNum(load.value2) ? load.value2 : load.value);
      if (load.x1 > load.x2) [v1, v2] = [v2, v1];
      loads.push({ kind: 1, position: x1, value: v1, valueEnd: v2, length: x2 - x1, isSelfWeight: false });
    } else if ([load.value, load.x].every(isNum)) {
      const value = sign(load.dir) * load.value;
      loads.push({ kind: 0, position: load.x, value, valueEnd: value, length: 0, isSelfWeight: false });
    }
  }
  const file = {
    format: 'BeamSmithXojo',
    version: 1,
    length,
    modulusOfElasticity: model.beam.E * 1000,
    momentOfInertia: model.beam.I * 1e-8,
    axialArea: model.beam.A * 1e-4,
    supports: model.supports.filter((s) => isNum(s.x)).map((s) => ({ kind: TYPE_TO_KIND[s.type] ?? 1, position: s.x })),
    loads,
  };
  if (desktop.integration && desktop.integration.schema === 1) {
    file.integration = { ...desktop.integration };
    // der Lastbeiwert γ_F, wie er jetzt im Trägernachweis steht (sonst der beim Öffnen übernommene)
    const beamDesign = model.design && model.design.beam;
    const gamma = beamDesign && isNum(beamDesign.gamma) && beamDesign.gamma > 0 ? beamDesign.gamma : model.profileFactor;
    if (isNum(gamma)) file.integration.profileDemandFactor = gamma;
  }
  if (sameProfile && desktop.profileProof) file.profileProof = desktop.profileProof;
  return file;
}
